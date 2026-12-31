/**
 * Fase 13.4 · Plataforma (só o dono): visão geral, contas (lista e ficha), planos e contatos do site.
 * O dono vê números e o cadastro das contas, nunca os dados internos dos clientes. Tudo passa por
 * funções do banco que conferem plataforma_admins.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  AtSign,
  Ban,
  Building2,
  CalendarPlus,
  Check,
  Copy,
  CreditCard,
  Globe,
  KeyRound,
  LogOut,
  Mail,
  MapPin,
  Pencil,
  Percent,
  Plus,
  Power,
  ShieldCheck,
  UserPlus,
  CalendarClock,
  CheckCircle2,
  Clock,
  FlaskConical,
  Hourglass,
  Inbox,
  Lock,
  MessageSquare,
  Tag,
  Users,
  Wallet,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import { Numero as NumeroPainel } from '../gestao/pecas.tsx';
import { COR_ALERTA, COR_ASSUNTO } from '../ui/CartaoInfo.tsx';
import { CabecalhoTela, Busca, Carregando, Vazio } from '../ui/Tela.tsx';
import { Abas } from '../ui/Abas.tsx';
import { Janela } from '../ui/Janela.tsx';
import { CampoCep, CampoCnpj, CampoMascara, CampoMoeda } from '../ui/Campos.tsx';
import { confirmar, pedirTexto } from '../ui/dialogo.tsx';
import { ContatosSite, type ContatoSite } from '../settings/ContatosSite.tsx';
import { MenuAcoes } from '../ui/MenuAcoes.tsx';
import { EscolherQuemAssume } from './EscolherQuemAssume.tsx';
import { umMesDepois } from './periodo.ts';
import { confirmarDescarte } from '../comum/BarraAlteracoes.tsx';
import { useRegistrarPendencias } from '../../hooks/usePendencias.ts';
import { useApp } from '../../context/AppContext.tsx';
import { arvoreEmpresas } from '../../utils/empresas.ts';
import { mensagemDeErro } from '../../services/supabaseDb.ts';
import type { Fornecedor } from '../../landing/publico.ts';
import { diasAte, formatCurrency, formatDate, formatDateTime } from '../../utils/formatters.ts';
import { cnpjValido, formatarCep, formatarTelefone } from '../../utils/mascaras.ts';
import type { DadosCep, DadosCnpj } from '../../services/consultas.ts';
import {
  ROTULO_ORIGEM,
  ROTULO_SITUACAO,
  SELO_SITUACAO,
  contasParecidas,
  dominioSugerido,
  empresasDoLoginPlataforma,
  operarLoginAdmin,
  sairDaEmpresa,
  textoEvento,
  type AdminDaEmpresa,
  type ContaParecida,
  type EmpresaDaFicha,
  type OrigemComercial,
  criarAdminConta,
  criarConta,
  criarEmpresaConta,
  criarLoginAdmin,
  definirSituacaoConta,
  fichaConta,
  definirSituacaoEmpresa,
  separarEmpresa,
  listarContas,
  listarPlanos,
  mudarPlano,
  prorrogarTeste,
  resumoPlataforma,
  alertaCadastro,
  salvarConta,
  salvarPlano,
  ROTULO_FORMA,
  atenderPedido,
  definirDesconto,
  definirPrecoConta,
  lerFornecedor,
  salvarFornecedor,
  salvarPlanoSite,
  registrarPagamento,
  valorEstimado,
  type FormaPagamento,
  type ContaPlataforma,
  type FichaConta as Ficha,
  type NovaConta,
  type Plano,
  type ResumoPlataforma,
  type SituacaoConta,
} from '../../services/plataformaDb.ts';

type Aba = 'geral' | 'contas' | 'planos' | 'contatos' | 'fornecedor';
type Filtro = 'todas' | SituacaoConta;

const SeloSituacao: React.FC<{ s: SituacaoConta; ate?: string | null }> = ({ s, ate }) => (
  <span className={`selo ${SELO_SITUACAO[s] || 'selo-neutro'}`}>
    {ROTULO_SITUACAO[s] || s}
    {(s === 'teste' || s === 'teste_vencido') && ate ? ` · até ${formatDate(ate)}` : ''}
  </span>
);

/** Senha provisória do administrador do cliente: aparece uma vez para repassar */
const SenhaGerada: React.FC<{
  email: string;
  senha: string;
  onFechar: () => void;
}> = ({ email, senha, onFechar }) => (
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
// Endereço da conta (Nova conta e Cadastro): CEP e CNPJ só preenchem o que está vazio
// ---------------------------------------------------------------------------------------------
interface Endereco {
  cep?: string;
  endereco?: string;
  numero?: string;
  complemento?: string;
  bairro?: string;
  cidade?: string;
  uf?: string;
}
const CHAVES_ENDERECO = ['cep', 'endereco', 'numero', 'complemento', 'bairro', 'cidade', 'uf'] as const;

/** Devolve só os campos de endereço que estavam vazios e agora têm valor novo */
const soVazios = (atual: Endereco, novo: Endereco): Endereco => {
  const r: Endereco = {};
  for (const k of CHAVES_ENDERECO) if (!(atual[k] || '').trim() && novo[k]) r[k] = novo[k];
  return r;
};
const enderecoDoCep = (d: DadosCep): Endereco => ({ endereco: d.endereco, bairro: d.bairro, cidade: d.cidade, uf: d.uf });
const enderecoDoCnpj = (d: DadosCnpj): Endereco => ({
  cep: d.cep ? formatarCep(d.cep) : undefined,
  endereco: d.logradouro,
  numero: d.numero,
  complemento: d.complemento,
  bairro: d.bairro,
  cidade: d.cidade,
  uf: d.uf,
});
const linhaEndereco = (e: { [K in keyof Endereco]?: string | null }) => {
  const rua = [e.endereco, e.numero].filter((x) => x?.trim()).join(', ');
  const cidade = [e.cidade, e.uf].filter((x) => x?.trim()).join('/');
  return [rua, e.complemento, e.bairro, cidade, e.cep ? `CEP ${e.cep}` : ''].filter((x) => x?.trim()).join(' · ');
};

const CamposEndereco: React.FC<{
  prefixo: string;
  valor: Endereco;
  /** Recebe uma função que calcula os campos novos a partir do estado mais recente */
  aplicar: (f: (atual: Endereco) => Endereco) => void;
}> = ({ prefixo, valor, aplicar }) => {
  const mudar = (p: Endereco) => aplicar(() => p);
  return (
    <fieldset className="grid grid-cols-1 gap-4 md:grid-cols-6">
      <legend className="secao-titulo mb-2">Endereço</legend>
      <div className="md:col-span-2">
        <label htmlFor={`${prefixo}-cep`} className="rotulo">
          CEP
        </label>
        <CampoCep id={`${prefixo}-cep`} inputMode="numeric" value={valor.cep || ''} onChange={(v) => mudar({ cep: v })} onAchado={(d) => aplicar((a) => soVazios(a, enderecoDoCep(d)))} />
      </div>
      <div className="md:col-span-3">
        <label htmlFor={`${prefixo}-logradouro`} className="rotulo">
          Logradouro
        </label>
        <input id={`${prefixo}-logradouro`} value={valor.endereco || ''} onChange={(e) => mudar({ endereco: e.target.value })} placeholder="Rua, avenida…" className="campo" />
      </div>
      <div>
        <label htmlFor={`${prefixo}-numero`} className="rotulo">
          Número
        </label>
        <input id={`${prefixo}-numero`} inputMode="numeric" value={valor.numero || ''} onChange={(e) => mudar({ numero: e.target.value })} className="campo" />
      </div>
      <div className="md:col-span-2">
        <label htmlFor={`${prefixo}-complemento`} className="rotulo">
          Complemento
        </label>
        <input id={`${prefixo}-complemento`} value={valor.complemento || ''} onChange={(e) => mudar({ complemento: e.target.value })} placeholder="Sala, andar…" className="campo" />
      </div>
      <div className="md:col-span-2">
        <label htmlFor={`${prefixo}-bairro`} className="rotulo">
          Bairro
        </label>
        <input id={`${prefixo}-bairro`} value={valor.bairro || ''} onChange={(e) => mudar({ bairro: e.target.value })} className="campo" />
      </div>
      <div>
        <label htmlFor={`${prefixo}-cidade`} className="rotulo">
          Cidade
        </label>
        <input id={`${prefixo}-cidade`} value={valor.cidade || ''} onChange={(e) => mudar({ cidade: e.target.value })} className="campo" />
      </div>
      <div>
        <label htmlFor={`${prefixo}-uf`} className="rotulo">
          UF
        </label>
        <input id={`${prefixo}-uf`} maxLength={2} value={valor.uf || ''} onChange={(e) => mudar({ uf: e.target.value.toUpperCase() })} className="campo" />
      </div>
    </fieldset>
  );
};
// ---------------------------------------------------------------------------------------------
// Nova conta
// ---------------------------------------------------------------------------------------------
const FormNovaConta: React.FC<{
  planos: Plano[];
  contato?: ContatoSite | null;
  onFechar: () => void;
  onCriada: (conta: string) => void;
}> = ({ planos, contato, onFechar, onCriada }) => {
  const aVenda = planos.filter((p) => p.ativo);
  const [d, setD] = useState<NovaConta>({
    nome: contato?.empresa || '',
    empresa: contato?.empresa || '',
    plano: '',
    teste: true,
    dias: 14,
    responsavel: contato?.nome || '',
    email: contato?.email || '',
    telefone: contato?.telefone || '',
    contatoId: contato?.id,
  });
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [senha, setSenha] = useState<{
    email: string;
    senha: string;
    conta: string;
  } | null>(null);
  const [senhas, setSenhas] = useState<{ email: string; senha: string }[]>([]);
  const [extras, setExtras] = useState<{ nome: string; email: string }[]>([]);
  const [parecidas, setParecidas] = useState<ContaParecida[]>([]);
  // o que veio preenchido (contato do site) não conta como alteração
  const [inicial] = useState(() => JSON.stringify(d));
  const alterado = !senha && (JSON.stringify(d) !== inicial || extras.some((x) => x.nome || x.email));
  const pendencias = alterado ? ['Nova conta ainda não criada'] : [];
  useRegistrarPendencias('plataforma-nova-conta', pendencias);
  const fechar = () => {
    if (!salvando) void confirmarDescarte(pendencias).then((ok) => ok && onFechar());
  };
  const mudar = (p: Partial<NovaConta>) => setD((v) => ({ ...v, ...p }));
  const conferirParecidas = () => {
    if (!dominioSugerido(d.email) && (d.cnpj || '').replace(/\D/g, '').length !== 14) return setParecidas([]);
    contasParecidas(d.email || '', d.cnpj).then(setParecidas, () => setParecidas([]));
  };

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!d.nome.trim()) return setErro('Informe o nome da conta.');
    if ((d.cnpj || '').trim() && !cnpjValido(d.cnpj || '')) return setErro('CNPJ inválido: confira os 14 números.');
    if (!d.plano) return setErro('Escolha o plano.');
    if (!!d.email?.trim() !== !!d.responsavel?.trim()) return setErro('Para criar o administrador, informe o nome e o e-mail dele.');
    if (extras.some((x) => !!x.nome.trim() !== !!x.email.trim())) return setErro('Em cada administrador extra, informe o nome e o e-mail, ou clique em "Tirar".');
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
      setSenha({
        email: geradas[0]?.email || '',
        senha: geradas[0]?.senha || '',
        conta: r.conta_id,
      });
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
      onFechar={() => (senha ? onCriada(senha.conta) : fechar())}
      rodape={
        <div className="ml-auto flex gap-2">
          {senha ? (
            <button type="button" onClick={() => onCriada(senha.conta)} className="btn btn-primario">
              Abrir a ficha da conta
            </button>
          ) : (
            <>
              <button type="button" onClick={fechar} disabled={salvando} className="btn btn-secundario">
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
              <label htmlFor="nc-nome" className="rotulo">
                Nome da conta (quem assina) *
              </label>
              <input id="nc-nome" required value={d.nome} onChange={(e) => mudar({ nome: e.target.value })} placeholder="Ex.: Construtora Alfa Ltda" className="campo" />
            </div>
            <div>
              <label htmlFor="nc-cnpj" className="rotulo">
                CNPJ
              </label>
              <CampoCnpj
                id="nc-cnpj"
                value={d.cnpj || ''}
                onChange={(v) => mudar({ cnpj: v })}
                onBlur={conferirParecidas}
                onAchado={(x) =>
                  setD((v) => ({
                    ...v,
                    nome: v.nome || x.nomeFantasia || x.razaoSocial,
                    empresa: v.empresa || x.nomeFantasia || x.razaoSocial,
                    telefone: v.telefone || (x.telefone ? formatarTelefone(x.telefone) : ''),
                    email: v.email || x.email || '',
                    ...soVazios(v, enderecoDoCnpj(x)),
                  }))
                }
              />
            </div>
            <div>
              <label htmlFor="nc-empresa" className="rotulo">
                Primeira empresa
              </label>
              <input id="nc-empresa" value={d.empresa || ''} onChange={(e) => mudar({ empresa: e.target.value })} placeholder="Ex.: Construtora Alfa Ltda" className="campo" />
            </div>
            <div>
              <label htmlFor="nc-plano" className="rotulo">
                Plano *
              </label>
              <select id="nc-plano" required value={d.plano} onChange={(e) => mudar({ plano: e.target.value })} className="campo">
                <option value="">Escolha o plano</option>
                {aVenda.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome} · {p.preco_assento > 0 ? `${formatCurrency(p.preco_assento)} por assento` : 'Sem preço definido'}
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
          <CamposEndereco prefixo="nc" valor={d} aplicar={(f) => setD((v) => ({ ...v, ...f(v) }))} />
          <fieldset className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <legend className="secao-titulo mb-2">Administrador do cliente (recebe login com senha provisória)</legend>
            <div>
              <label htmlFor="nc-resp" className="rotulo">
                Nome
              </label>
              <input id="nc-resp" value={d.responsavel || ''} onChange={(e) => mudar({ responsavel: e.target.value })} placeholder="Nome do responsável" className="campo" />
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
              <CampoMascara id="nc-tel" tipo="telefone" value={d.telefone || ''} onChange={(v) => mudar({ telefone: v })} />
            </div>
          </fieldset>
          {extras.map((x, i) => (
            <div key={i} className="grid grid-cols-1 items-end gap-3 md:grid-cols-3">
              <input
                aria-label={`Nome do administrador ${i + 2}`}
                placeholder="Nome do responsável"
                value={x.nome}
                onChange={(e) => setExtras((l) => l.map((y, j) => (j === i ? { ...y, nome: e.target.value } : y)))}
                className="campo"
              />
              <input
                aria-label={`E-mail do administrador ${i + 2}`}
                type="email"
                placeholder="E-mail"
                value={x.email}
                onChange={(e) => setExtras((l) => l.map((y, j) => (j === i ? { ...y, email: e.target.value } : y)))}
                className="campo"
              />
              <button type="button" onClick={() => setExtras((l) => l.filter((_, j) => j !== i))} className="btn btn-sm btn-discreto">
                Tirar
              </button>
            </div>
          ))}
          <button type="button" onClick={() => setExtras((l) => [...l, { nome: '', email: '' }])} className="btn btn-sm btn-secundario">
            <UserPlus /> Mais um administrador (opcional)
          </button>
          <fieldset className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <legend className="secao-titulo mb-2">Contato financeiro e origem</legend>
            <input
              aria-label="Contato financeiro: nome"
              placeholder="Nome (financeiro)"
              value={d.financeiroNome || ''}
              onChange={(e) => mudar({ financeiroNome: e.target.value })}
              className="campo"
            />
            <input
              aria-label="Contato financeiro: e-mail"
              type="email"
              placeholder="E-mail (financeiro)"
              value={d.financeiroEmail || ''}
              onChange={(e) => mudar({ financeiroEmail: e.target.value })}
              className="campo"
            />
            <CampoMascara
              aria-label="Contato financeiro: telefone"
              tipo="telefone"
              placeholder="Telefone (financeiro)"
              value={d.financeiroTelefone || ''}
              onChange={(v) => mudar({ financeiroTelefone: v })}
            />
            <select
              aria-label="Origem comercial"
              value={d.origemComercial || ''}
              onChange={(e) =>
                mudar({
                  origemComercial: e.target.value as OrigemComercial | '',
                })
              }
              className="campo"
            >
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

/** "Hoje" no fuso do navegador, para os campos de data */
const hojeIso = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const somarDias = (iso: string, dias: number) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + dias);
  return d.toISOString().slice(0, 10);
};

/** Campos do "Editar cadastro" a partir da ficha */
const cadastroDe = (x: Ficha) => ({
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
  cep: x.cep || '',
  endereco: x.endereco || '',
  numero: x.numero || '',
  complemento: x.complemento || '',
  bairro: x.bairro || '',
  cidade: x.cidade || '',
  uf: x.uf || '',
});

/** 13.5: Registrar pagamento (o mesmo caminho que o webhook do Asaas vai usar) */
const FormPagamento: React.FC<{
  ficha: Ficha;
  onFechar: () => void;
  onSalvo: (texto: string) => void;
}> = ({ ficha, onFechar, onSalvo }) => {
  // começa no dia seguinte ao pago até (ou hoje) e vai até um mês depois
  const inicio = ficha.pago_ate && ficha.pago_ate >= hojeIso() ? somarDias(ficha.pago_ate, 1) : hojeIso();
  const [p, setP] = useState({
    valor: ficha.valor.valor || 0,
    forma: 'pix' as FormaPagamento,
    de: inicio,
    ate: umMesDepois(inicio),
    observacao: '',
  });
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  // o que veio sugerido não conta como alteração
  const [inicial] = useState(() => JSON.stringify(p));
  const pendencias = JSON.stringify(p) !== inicial ? ['Pagamento não registrado'] : [];
  useRegistrarPendencias('plataforma-pagamento', pendencias);
  const fechar = () => {
    if (!salvando) void confirmarDescarte(pendencias).then((ok) => ok && onFechar());
  };
  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (salvando) return;
    if (!(p.valor > 0)) return setErro('Informe o valor pago.');
    setSalvando(true);
    setErro('');
    // o painel ainda não estorna: confere antes de gravar
    const ok = await confirmar({
      titulo: 'Conferir o pagamento',
      mensagem:
        `Conta: ${ficha.nome}\nValor: ${formatCurrency(p.valor)}\nPeríodo: ${formatDate(p.de)} a ${formatDate(p.ate)}\n\n` +
        (ficha.situacao === 'suspensa' ? 'A conta está suspensa e será reativada. ' : '') +
        'Não dá para desfazer pelo painel.',
      confirmar: 'Confirmar pagamento',
      cancelar: 'Voltar',
    });
    if (!ok) return setSalvando(false);
    try {
      await registrarPagamento(ficha.id, p);
      onSalvo(`Pagamento registrado. A conta fica ativa até ${formatDate(p.ate)}.`);
    } catch (err) {
      setErro(mensagemDeErro(err));
      setSalvando(false);
    }
  };
  return (
    <Janela
      titulo={`Registrar pagamento · ${ficha.nome}`}
      idTitulo="janela-pagamento-titulo"
      subtitulo="Ao registrar, a conta fica ativa até o fim do período pago."
      icone={<CreditCard />}
      onFechar={fechar}
      rodape={
        <div className="ml-auto flex gap-2">
          <button type="button" onClick={fechar} disabled={salvando} className="btn btn-secundario">
            Cancelar
          </button>
          <button type="submit" form="form-pagamento" disabled={salvando} className="btn btn-primario">
            {salvando ? 'Registrando…' : 'Registrar pagamento'}
          </button>
        </div>
      }
    >
      <form id="form-pagamento" onSubmit={salvar} className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="pg-valor" className="rotulo">
            Valor pago *
          </label>
          <CampoMoeda id="pg-valor" valor={p.valor} onMudar={(v) => setP({ ...p, valor: v ?? 0 })} />
          <p className="ajuda">Estimado do mês: {formatCurrency(ficha.valor.valor)}</p>
        </div>
        <div>
          <label htmlFor="pg-forma" className="rotulo">
            Forma *
          </label>
          <select id="pg-forma" value={p.forma} onChange={(e) => setP({ ...p, forma: e.target.value as FormaPagamento })} className="campo">
            {(Object.keys(ROTULO_FORMA) as FormaPagamento[]).map((f) => (
              <option key={f} value={f}>
                {ROTULO_FORMA[f]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="pg-de" className="rotulo">
            Período pago: de *
          </label>
          <input
            id="pg-de"
            type="date"
            required
            value={p.de}
            onChange={(e) =>
              setP({
                ...p,
                de: e.target.value,
                ate: e.target.value ? umMesDepois(e.target.value) : p.ate,
              })
            }
            className="campo"
          />
        </div>
        <div>
          <label htmlFor="pg-ate" className="rotulo">
            até *
          </label>
          <input id="pg-ate" type="date" required min={p.de} value={p.ate} onChange={(e) => setP({ ...p, ate: e.target.value })} className="campo" />
        </div>
        <div className="md:col-span-2">
          <label htmlFor="pg-obs" className="rotulo">
            Observação
          </label>
          <input
            id="pg-obs"
            value={p.observacao}
            onChange={(e) => setP({ ...p, observacao: e.target.value })}
            placeholder="Nº do comprovante, NF, combinado com o cliente"
            className="campo"
          />
        </div>
        {erro && <p className="erro md:col-span-2">{erro}</p>}
      </form>
    </Janela>
  );
};

const FichaDaConta: React.FC<{
  contaId: string;
  planos: Plano[];
  onFechar: () => void;
  onMudou: () => void;
  onAbrirConta: (id: string) => void;
}> = ({ contaId, planos, onFechar, onMudou, onAbrirConta }) => {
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
    cep: '',
    endereco: '',
    numero: '',
    complemento: '',
    bairro: '',
    cidade: '',
    uf: '',
  });
  const [plano, setPlano] = useState('');
  const [senha, setSenha] = useState<{ email: string; senha: string } | null>(null);
  const [trocandoAssinante, setTrocandoAssinante] = useState(false);
  // Ficha no modelo mesclado (07/12): resumo e pendências no topo, assuntos em abas, cadastro em janela
  const [aba, setAba] = useState<'empresas' | 'cobranca' | 'historico'>('empresas');
  const [editandoCad, setEditandoCad] = useState(false);

  const aplicar = (x: Ficha) => {
    setF(x);
    setCad(cadastroDe(x));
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

  /** true = gravou (mesmo que a releitura da ficha falhe) */
  const fazer = async (fn: () => Promise<unknown>, texto: string) => {
    setOcupado(true);
    setErro('');
    setAviso('');
    try {
      await fn();
    } catch (err) {
      setErro(mensagemDeErro(err));
      setOcupado(false);
      return false;
    }
    onMudou();
    try {
      await ler();
      setAviso(texto);
    } catch {
      setErro(`${texto} Não foi possível atualizar a ficha: feche e abra de novo.`);
    }
    setOcupado(false);
    return true;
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

  // 13.5: reativar volta à situação de antes (teste continua teste); assinatura ativa só com pagamento
  const reativar = async () => {
    if (!f) return;
    const ok = await confirmar({
      titulo: `Reativar ${f.nome}`,
      mensagem:
        'A conta volta à situação de antes da suspensão: em teste continua em teste (com o mesmo prazo) e assinatura continua até a data paga. Para ativar a assinatura, registre o pagamento.',
      confirmar: 'Reativar',
      cancelar: 'Voltar',
    });
    if (ok) void fazer(() => definirSituacaoConta(contaId, 'ativa'), 'Conta reativada.');
  };
  const [pagando, setPagando] = useState(false);
  const [desconto, setDesconto] = useState<number | null>(null);
  const [precoConta, setPrecoConta] = useState<{ preco: number; minimo: number } | null>(null);

  // 07/12 (modelo A): a principal no topo; as gerenciadas abaixo dela
  const arvore = arvoreEmpresas(f?.empresas || []);
  // 07/12: gerenciada que sai do contrato da MSP (desativar) ou vira cliente direto (separar)
  const desativarEmpresa = async (e: EmpresaDaFicha) => {
    const motivo = await pedirTexto({
      titulo: `Desativar ${e.nome}`,
      mensagem: `Ninguém entra mais em ${e.nome} e ela sai do seletor de empresas. Os dados ficam guardados e dá para reativar depois.`,
      rotulo: 'Motivo (ex.: saiu do contrato da MSP)',
      minimo: 5,
      confirmar: 'Desativar empresa',
      cancelar: 'Voltar',
      perigo: true,
    });
    if (motivo) void fazer(() => definirSituacaoEmpresa(e.id, false, motivo), `${e.nome} desativada.`);
  };
  const reativarEmpresa = async (e: EmpresaDaFicha) => {
    const ok = await confirmar({
      titulo: `Reativar ${e.nome}`,
      mensagem: 'A empresa volta ao seletor e quem tem acesso a ela volta a entrar.',
      confirmar: 'Reativar',
      cancelar: 'Voltar',
    });
    if (ok) void fazer(() => definirSituacaoEmpresa(e.id, true), `${e.nome} reativada.`);
  };
  const separar = async (e: EmpresaDaFicha) => {
    const msp = arvore.principal?.nome || f?.nome || 'a conta';
    const motivo = await pedirTexto({
      titulo: `Separar ${e.nome} em conta própria`,
      mensagem:
        `${e.nome} deixa de ser gerenciada por ${msp} e vira uma conta nova, cliente direto da plataforma, em teste de 14 dias no mesmo plano (ou no plano à venda mais barato). ` +
        `A equipe de ${msp} perde o acesso a ela, e as pessoas de ${e.nome} perdem o acesso às empresas de ${msp}. ` +
        `O histórico (chamados, equipamentos, termos) fica com ${e.nome}. Os Administradores da T.I. de ${e.nome} viram os responsáveis da conta nova. Não dá para desfazer por aqui.`,
      rotulo: 'Motivo',
      minimo: 5,
      confirmar: 'Separar empresa',
      cancelar: 'Voltar',
      perigo: true,
    });
    if (!motivo) return;
    let nova = '';
    await fazer(async () => {
      nova = await separarEmpresa(e.id, motivo);
    }, `${e.nome} agora é uma conta própria.`);
    if (nova) onAbrirConta(nova);
  };
  const novaEmpresa = async () => {
    const nome = await pedirTexto({
      titulo: `Nova empresa em ${f?.nome}`,
      rotulo: 'Nome da empresa',
      minimo: 2,
      confirmar: 'Criar empresa',
      cancelar: 'Voltar',
    });
    if (nome) void fazer(() => criarEmpresaConta(contaId, nome), `${nome} criada.`);
  };

  type Admin = AdminDaEmpresa;
  const gerarLogin = async (a: Admin) => {
    // quem já entra perde a senha atual e as sessões abertas
    if (a.tem_login) {
      const ok = await confirmar({
        titulo: `Nova senha provisória para ${a.nome}`,
        mensagem: 'A senha atual deixa de valer na hora e as sessões abertas caem. A pessoa só volta a entrar com a senha nova, que aparece uma vez para você repassar.',
        confirmar: 'Gerar nova senha',
        cancelar: 'Voltar',
        perigo: true,
      });
      if (!ok) return;
    }
    await fazer(async () => {
      const r = await criarLoginAdmin(a.colaborador_id);
      if (r.senha) setSenha({ email: r.email, senha: r.senha });
    }, 'Login do administrador pronto.');
  };

  const trocarPlano = async () => {
    if (!f) return;
    const novo = planos.find((p) => p.id === plano);
    if (f.valor.preco_travado) {
      const depois =
        novo && novo.preco_assento > 0
          ? `${formatCurrency(novo.preco_assento)} por pessoa, mínimo ${novo.minimo_assentos}`
          : 'sem preço travado, segue o plano novo (hoje sem preço definido)';
      const ok = await confirmar({
        titulo: `Mudar ${f.nome} para o plano ${novo?.nome || plano}`,
        mensagem: `Preço de hoje (travado): ${formatCurrency(f.valor.preco_assento)} por pessoa, mínimo ${f.valor.minimo}.\nPassa a valer: ${depois}.\n\nVoltar ao plano anterior não recupera o preço de hoje.`,
        confirmar: 'Mudar o plano',
        cancelar: 'Voltar',
      });
      if (!ok) return;
    }
    await fazer(() => mudarPlano(contaId, plano), 'Plano alterado.');
  };

  const cadAlterado = editandoCad && !!f && JSON.stringify(cad) !== JSON.stringify(cadastroDe(f));
  const pendenciasCad = cadAlterado ? ['Cadastro da conta não salvo'] : [];
  useRegistrarPendencias('plataforma-cadastro', pendenciasCad);
  const fecharCadastro = () => {
    if (ocupado) return;
    void confirmarDescarte(pendenciasCad).then((ok) => {
      if (!ok) return;
      setEditandoCad(false);
      setErro('');
      if (f) setCad(cadastroDe(f));
    });
  };
  const enviarLink = async (a: Admin) => {
    const ok = await confirmar({
      titulo: `Enviar link de senha para ${a.email}`,
      mensagem: 'A pessoa recebe um e-mail para definir uma senha nova. A senha atual continua valendo até ela trocar.',
      confirmar: 'Enviar link',
      cancelar: 'Voltar',
    });
    if (ok) void fazer(() => operarLoginAdmin(a.colaborador_id, 'link'), `Link enviado para ${a.email}.`);
  };
  const bloquear = async (a: Admin) => {
    if (a.bloqueado) return void fazer(() => operarLoginAdmin(a.colaborador_id, 'desbloquear'), `${a.nome} pode entrar de novo.`);
    const ok = await confirmar({
      titulo: `Bloquear o login de ${a.nome}`,
      mensagem: 'A pessoa não entra mais até ser desbloqueada, em nenhuma empresa. Nada é apagado.',
      confirmar: 'Bloquear',
      cancelar: 'Voltar',
      perigo: true,
    });
    if (ok) void fazer(() => operarLoginAdmin(a.colaborador_id, 'bloquear'), `Login de ${a.nome} bloqueado.`);
  };
  const trocarEmail = async (a: Admin) => {
    const novo = await pedirTexto({
      titulo: `Trocar o e-mail de ${a.nome}`,
      mensagem: `Hoje: ${a.email}. O login passa a ser o e-mail novo.`,
      rotulo: 'E-mail novo',
      minimo: 5,
      confirmar: 'Trocar e-mail',
      cancelar: 'Voltar',
    });
    if (novo) void fazer(() => operarLoginAdmin(a.colaborador_id, 'email', novo), 'E-mail trocado.');
  };

  const interna = f?.origem === 'interno';
  // 08/12: a plataforma só fala com o assinante (responsável pela conta). Quem administra cada
  // empresa é assunto do cliente, em Pessoas e acessos. Uma pessoa só, mesmo com ficha em várias empresas.
  const empresasOrdem = arvore.principal ? [arvore.principal, ...arvore.gerenciadas] : f?.empresas || [];
  const assinantes: Admin[] = [];
  for (const a of empresasOrdem.flatMap((e) => e.administradores).filter((x) => x.responsavel)) {
    const i = assinantes.findIndex((x) => x.email.toLowerCase() === a.email.toLowerCase());
    if (i < 0) assinantes.push(a);
    else if (assinantes[i].perfil_acesso && !a.perfil_acesso) assinantes[i] = a;
  }
  const empresaDoAssinante = arvore.principal || empresasOrdem.find((e) => e.situacao === 'ativa') || empresasOrdem[0];
  const semAssinante = !!f && !interna && assinantes.length === 0 && !!empresaDoAssinante;
  // Administrador cujo login falhou na criação: não é assinante nem candidato, só dá para resolver aqui
  const semLogin = (!interna && empresaDoAssinante?.administradores.filter((a) => !a.tem_login && !a.perfil_acesso && !assinantes.some((x) => x.colaborador_id === a.colaborador_id))) || [];
  const diasTeste = f?.situacao === 'teste' && f.teste_ate ? diasAte(f.teste_ate) : undefined;
  return (
    <>
      <Janela
        titulo={f ? f.nome : 'Conta'}
        subtitulo={f ? <SeloSituacao s={f.situacao_efetiva} ate={f.teste_ate} /> : undefined}
        icone={<Building2 />}
        tamanho="ficha"
        onFechar={onFechar}
      >
        {!f ? (
          erro ? (
            <p className="erro">{erro}</p>
          ) : (
            <Carregando linhas={4} />
          )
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

            {/* Pedidos do cliente */}
            {f.pedidos.map((pd) => (
              <div key={pd.id} role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-blue-900">
                <span className="flex-1">
                  {pd.tipo === 'assinar'
                    ? 'O cliente pediu para assinar'
                    : pd.tipo === 'trocar_plano'
                      ? `O cliente pediu para trocar de plano${pd.observacao ? `: ${pd.observacao}` : ''}`
                      : `O cliente pediu o cancelamento${pd.observacao ? `: ${pd.observacao}` : ''}`}{' '}
                  · {formatDateTime(pd.criado_em)}
                </span>
                {pd.tipo === 'trocar_plano' ? null : pd.tipo === 'assinar' ? (
                  <button type="button" disabled={ocupado} onClick={() => setPagando(true)} className="btn btn-sm btn-primario">
                    <CreditCard /> Registrar pagamento
                  </button>
                ) : (
                  <button type="button" disabled={ocupado} onClick={() => void suspenderOuCancelar('cancelada')} className="btn btn-sm btn-perigo">
                    Cancelar conta
                  </button>
                )}
                <button
                  type="button"
                  disabled={ocupado}
                  onClick={() => void fazer(() => atenderPedido(pd.id), pd.tipo === 'trocar_plano' ? 'Plano trocado e pedido atendido.' : 'Pedido marcado como atendido.')}
                  className={`btn btn-sm ${pd.tipo === 'trocar_plano' ? 'btn-primario' : 'btn-secundario'}`}
                >
                  <Check /> {pd.tipo === 'trocar_plano' ? 'Aplicar a troca' : 'Marcar como atendido'}
                </button>
              </div>
            ))}

            {/* Pendente (modelo B): o que espera o dono, com o botão que resolve */}
            {(semAssinante || (diasTeste !== undefined && diasTeste <= 7)) && (
              <div role="status" className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                <p className="font-semibold">Pendente</p>
                {semAssinante && (
                  <p className="flex flex-wrap items-center gap-2">
                    <AlertTriangle className="ico-sm shrink-0" aria-hidden="true" />
                    <span className="flex-1">A conta está sem assinante.</span>
                    <button type="button" disabled={ocupado} onClick={() => setTrocandoAssinante(true)} className="btn btn-sm btn-primario">
                      <UserPlus /> Escolher o assinante
                    </button>
                  </p>
                )}
                {diasTeste !== undefined && diasTeste <= 7 && (
                  <p className="flex flex-wrap items-center gap-2">
                    <CalendarPlus className="ico-sm shrink-0" aria-hidden="true" />
                    <span className="flex-1">
                      {diasTeste < 0 ? 'O teste terminou' : diasTeste === 0 ? 'O teste termina hoje' : `O teste termina em ${diasTeste} ${diasTeste === 1 ? 'dia' : 'dias'}`} ({formatDate(f.teste_ate!)}).
                    </span>
                    <button type="button" disabled={ocupado} onClick={() => void fazer(() => prorrogarTeste(contaId, 14), 'Teste estendido por 14 dias.')} className="btn btn-sm btn-secundario">
                      Estender 14 dias
                    </button>
                  </p>
                )}
              </div>
            )}

            {/* Ações da conta: as do dia a dia à vista; suspender e cancelar no menu */}
            <div className="flex flex-wrap items-center gap-2">
              {!interna && (
                <button type="button" disabled={ocupado || f.situacao === 'cancelada'} onClick={() => setPagando(true)} className="btn btn-primario">
                  <CreditCard /> Registrar pagamento
                </button>
              )}
              <button type="button" disabled={ocupado} onClick={() => { setErro(''); setEditandoCad(true); }} className="btn btn-secundario">
                <Pencil /> Editar cadastro
              </button>
              {!interna && (
                <MenuAcoes
                  rotulo="Mais ações da conta"
                  acoes={[
                    ...[7, 14, 30].map((dias) => ({
                      rotulo: `Estender teste ${dias} dias`,
                      icone: <CalendarPlus />,
                      onClick: () => void fazer(() => prorrogarTeste(contaId, dias), `Teste estendido por ${dias} dias.`),
                      oculto: f.situacao !== 'teste',
                    })),
                    { rotulo: 'Reativar', icone: <Power />, onClick: () => void reativar(), oculto: f.situacao !== 'suspensa' && f.situacao !== 'cancelada' },
                    { rotulo: 'Suspender', icone: <Ban />, onClick: () => void suspenderOuCancelar('suspensa'), oculto: f.situacao === 'suspensa' || f.situacao === 'cancelada', perigo: true },
                    { rotulo: 'Cancelar conta', icone: <Ban />, onClick: () => void suspenderOuCancelar('cancelada'), oculto: f.situacao === 'cancelada', perigo: true },
                  ]}
                />
              )}
            </div>

            {/* Resumo (modelo B) */}
            {!interna ? (
              <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
                  <NumeroPainel
                    rotulo={f.situacao === 'teste' ? 'Teste até' : 'Pago até'}
                    valor={f.situacao === 'teste' ? (f.teste_ate ? formatDate(f.teste_ate) : 'Sem prazo') : f.pago_ate ? formatDate(f.pago_ate) : 'Sem pagamento'}
                    detalhe={f.exclusao_prevista ? `Exclusão prevista: ${formatDate(f.exclusao_prevista)}` : undefined}
                    icone={CalendarClock}
                    cor={COR_ASSUNTO.prazo}
                    tom={f.exclusao_prevista ? 'problema' : undefined}
                  />
                  <NumeroPainel
                    rotulo="Assentos em uso"
                    valor={f.valor.assentos.toLocaleString('pt-BR')}
                    detalhe={`Cobrados: ${f.valor.cobrados.toLocaleString('pt-BR')} (mínimo ${f.valor.minimo})`}
                    icone={Users}
                    cor={COR_ASSUNTO.pessoa}
                  />
                  <NumeroPainel
                    rotulo="Preço da faixa"
                    valor={formatCurrency(f.valor.preco_faixa)}
                    detalhe={f.valor.desconto_volume ? `${f.valor.desconto_volume}% por volume` : 'por assento/mês'}
                    icone={Tag}
                    cor={COR_ASSUNTO.licenca}
                  />
                  <NumeroPainel
                    rotulo="Estimado do mês"
                    valor={formatCurrency(f.valor.valor)}
                    detalhe={f.valor.desconto_conta ? `com ${f.valor.desconto_conta}% de desconto` : undefined}
                    icone={Wallet}
                    cor={COR_ASSUNTO.gasto}
                  />
                  <NumeroPainel
                    rotulo="Empresas"
                    valor={String(f.uso_empresas)}
                    detalhe={`${f.uso_usuarios} ${f.uso_usuarios === 1 ? 'usuário' : 'usuários'} com login · ${f.uso_ativos.toLocaleString('pt-BR')} ativos`}
                    icone={Building2}
                    cor={COR_ASSUNTO.fornecedor}
                  />
                </div>
            ) : (
              <p className="texto-aux">
                {f.uso_empresas} {f.uso_empresas === 1 ? 'empresa ativa' : 'empresas ativas'} · {f.uso_usuarios} {f.uso_usuarios === 1 ? 'usuário' : 'usuários'} com login
              </p>
            )}

            {/* 08/12: o assinante, único contato da plataforma com a conta */}
            {assinantes.length > 0 && (
              <section className="cartao space-y-2 p-4">
                <h3 className="secao-titulo">Assinante</h3>
                <ul className="divide-y divide-slate-100">
                  {assinantes.map((a) => (
                    <li key={a.colaborador_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span className="min-w-0">
                        <span className="font-semibold text-slate-900">{a.nome}</span> <span className="texto-aux">{a.email}</span>
                        {a.bloqueado && <span className="selo selo-problema ml-1">Login bloqueado</span>}
                        <span className="texto-aux block">
                          {a.tem_login || a.perfil_acesso ? (a.ultimo_acesso ? `Último acesso ${formatDateTime(a.ultimo_acesso)}` : 'Ainda não entrou') : 'Sem login'}
                        </span>
                      </span>
                      <span className="flex items-center gap-1">
                        {!a.perfil_acesso && (
                          <button type="button" disabled={ocupado} onClick={() => void gerarLogin(a)} className="btn btn-sm btn-secundario">
                            <KeyRound /> {a.tem_login ? 'Nova senha provisória' : 'Criar acesso'}
                          </button>
                        )}
                        <MenuAcoes
                          acoes={[
                            { rotulo: 'Enviar link de senha', icone: <Mail />, onClick: () => void enviarLink(a), oculto: a.perfil_acesso || !a.tem_login },
                            {
                              rotulo: a.bloqueado ? 'Desbloquear o login' : 'Bloquear o login',
                              icone: a.bloqueado ? <ShieldCheck /> : <Ban />,
                              onClick: () => void bloquear(a),
                              oculto: a.perfil_acesso || !a.tem_login,
                              perigo: !a.bloqueado,
                            },
                            { rotulo: 'Trocar e-mail', icone: <AtSign />, onClick: () => void trocarEmail(a), oculto: a.perfil_acesso },
                            { rotulo: 'Trocar o assinante', icone: <UserPlus />, onClick: () => setTrocandoAssinante(true), oculto: !empresaDoAssinante },
                          ]}
                        />
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {semLogin.length > 0 && (
              <section className="cartao space-y-2 p-4">
                <h3 className="secao-titulo">Administradores sem login</h3>
                <ul className="divide-y divide-slate-100">
                  {semLogin.map((a) => (
                    <li key={a.colaborador_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span className="min-w-0">
                        <span className="font-semibold text-slate-900">{a.nome}</span> <span className="texto-aux">{a.email}</span>
                      </span>
                      <button type="button" disabled={ocupado} onClick={() => void gerarLogin(a)} className="btn btn-sm btn-secundario">
                        <KeyRound /> Criar acesso
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Assuntos em abas (modelo A) */}
            <Abas
              rotulo="Assuntos da conta"
              ativa={aba}
              onMudar={setAba}
              itens={[
                { id: 'empresas' as const, rotulo: `Empresas (${f.empresas.length})` },
                ...(!interna ? [{ id: 'cobranca' as const, rotulo: 'Cobrança e pagamentos' }] : []),
                { id: 'historico' as const, rotulo: 'Histórico' },
              ]}
            />

            {aba === 'cobranca' && !interna && (
              <div className="space-y-4">
                <section className="cartao space-y-3 p-4">
                  <h3 className="secao-titulo">Plano e preço</h3>
                  <div className="flex flex-wrap items-end gap-2">
                  <div>
                    <label htmlFor="fc-plano" className="rotulo">
                      Plano
                    </label>
                    <select id="fc-plano" value={plano} onChange={(e) => setPlano(e.target.value)} className="campo">
                      {planos
                        .filter((p) => p.ativo || p.id === f.plano)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.nome} · {p.preco_assento > 0 ? `${formatCurrency(p.preco_assento)} por assento` : 'Sem preço definido'}, mínimo {p.minimo_assentos}
                          </option>
                        ))}
                    </select>
                  </div>
                  {plano !== f.plano && (
                    <button type="button" disabled={ocupado} onClick={() => void trocarPlano()} className="btn btn-primario">
                      Mudar plano
                    </button>
                  )}
                  <div>
                    <label htmlFor="fc-desconto" className="rotulo">
                      Desconto da conta (%)
                    </label>
                    <input
                      id="fc-desconto"
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      value={desconto ?? f.desconto_pct}
                      onChange={(e) => setDesconto(e.target.value === '' ? 0 : Number(e.target.value))}
                      className="campo w-28"
                    />
                  </div>
                  {desconto != null && desconto !== f.desconto_pct && (
                    <button
                      type="button"
                      disabled={ocupado}
                      onClick={() => void fazer(() => definirDesconto(contaId, desconto), `Desconto de ${desconto}% salvo.`).then((ok) => ok && setDesconto(null))}
                      className="btn btn-secundario"
                    >
                      <Percent /> Salvar desconto
                    </button>
                  )}
                </div>
                  {/* Seção 47: preço travado na assinatura; reajuste manual desta conta */}
                {f.origem !== 'interno' && (
                  <div className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
                    <div>
                      <label htmlFor="fc-preco" className="rotulo">
                        Preço por pessoa da conta
                      </label>
                      <CampoMoeda id="fc-preco" valor={precoConta?.preco ?? f.valor.preco_assento} onMudar={(v) => setPrecoConta({ preco: v ?? 0, minimo: precoConta?.minimo ?? f.valor.minimo })} />
                    </div>
                    <div>
                      <label htmlFor="fc-minimo" className="rotulo">
                        Mínimo de pessoas
                      </label>
                      <input
                        id="fc-minimo"
                        type="number"
                        min={1}
                        value={precoConta?.minimo ?? f.valor.minimo}
                        onChange={(e) => setPrecoConta({ preco: precoConta?.preco ?? f.valor.preco_assento, minimo: Math.max(1, Number(e.target.value) || 1) })}
                        className="campo w-28"
                      />
                    </div>
                    {precoConta && (
                      <button
                        type="button"
                        disabled={ocupado}
                        onClick={() => void fazer(() => definirPrecoConta(contaId, precoConta.preco, precoConta.minimo), 'Preço da conta salvo.').then((ok) => ok && setPrecoConta(null))}
                        className="btn btn-secundario"
                      >
                        Salvar preço da conta
                      </button>
                    )}
                    {f.valor.preco_travado && !precoConta && (
                      <button type="button" disabled={ocupado} onClick={() => void fazer(() => definirPrecoConta(contaId, null, null), 'A conta voltou a seguir o preço do plano.')} className="btn btn-sm btn-discreto">
                        Seguir o preço do plano
                      </button>
                    )}
                    <p className="texto-aux w-full">
                      {f.valor.preco_travado
                        ? `Travado${f.valor.contratado_em ? ` em ${formatDate(f.valor.contratado_em)}` : ''}. O plano hoje: ${formatCurrency(f.valor.preco_plano ?? 0)} por pessoa, mínimo ${f.valor.minimo_plano ?? 1}. Reajuste da tabela não muda esta conta.`
                        : 'Segue o preço do plano. Trava sozinho no primeiro pagamento registrado.'}
                    </p>
                  </div>
                )}
                  <p className="texto-aux">
                  {f.uso_empresas} {f.uso_empresas === 1 ? 'empresa ativa' : 'empresas ativas'} · {f.uso_usuarios} {f.uso_usuarios === 1 ? 'usuário' : 'usuários'} com login ·{' '}
                  {f.uso_ativos.toLocaleString('pt-BR')} ativos. Assento é a pessoa gerenciada (colaborador não desligado, sem contar externos).
                </p>
                </section>
            {/* Pagamentos */}
            {!interna && (
              <section className="cartao space-y-2 p-4">
                <h3 className="secao-titulo">Pagamentos registrados</h3>
                {f.pagamentos.length === 0 ? (
                  <p className="texto-aux">
                    Nenhum pagamento ainda.{' '}
                    <button type="button" className="link" onClick={() => setPagando(true)}>
                      Registrar o primeiro
                    </button>
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {f.pagamentos.map((pg) => (
                      <li key={pg.id} className="flex flex-wrap justify-between gap-2 py-1.5">
                        <span>
                          <span className="num font-semibold text-slate-900">{formatCurrency(pg.valor)}</span> · {ROTULO_FORMA[pg.forma]} · {formatDate(pg.periodo_de)} a{' '}
                          {formatDate(pg.periodo_ate)}
                          {pg.observacao && <span className="texto-aux block">{pg.observacao}</span>}
                        </span>
                        <span className="texto-aux">
                          {formatDateTime(pg.criado_em)} · {pg.origem === 'asaas' ? 'Asaas' : pg.por_email || 'painel'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
              </div>
            )}

            {aba === 'empresas' && (
              <>
            {/* Empresas da conta (08/12: sem a lista de pessoas; quem cuida delas é o assinante) */}
            <section className="cartao space-y-3 p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="secao-titulo">Empresas</h3>
                <button type="button" disabled={ocupado} onClick={() => void novaEmpresa()} className="btn btn-sm btn-secundario">
                  <Plus /> Nova empresa
                </button>
              </div>
              {empresasOrdem.map((e) => {
                const ativa = e.situacao === 'ativa';
                const gerenciada = !!arvore.principal && !e.principal;
                return (
                  <React.Fragment key={e.id}>
                  {arvore.principal && e === arvore.gerenciadas[0] && <p className="texto-aux pt-1">Gerenciadas por {arvore.principal.nome}</p>}
                  <div className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 ${gerenciada ? 'ml-4' : ''} ${ativa ? '' : 'opacity-60'}`}>
                    <span>
                      <span className="font-semibold text-slate-900">{e.nome}</span>
                      {arvore.principal && <span className={`selo ml-1 ${e.principal ? 'selo-info' : 'selo-neutro'}`}>{e.principal ? 'Principal' : 'Gerenciada'}</span>}
                      {!ativa && <span className="selo selo-neutro ml-1">Desativada</span>}
                      <span className="texto-aux block">
                        {e.assentos} {e.assentos === 1 ? 'assento' : 'assentos'} · {e.usuarios} {e.usuarios === 1 ? 'usuário' : 'usuários'} com login · {e.ativos} ativos · criada
                        em {formatDate(e.criada_em)}
                      </span>
                    </span>
                    {gerenciada && (
                      <MenuAcoes
                        acoes={[
                          { rotulo: 'Desativar empresa (saiu do contrato)', icone: <Power />, onClick: () => void desativarEmpresa(e), oculto: !ativa, perigo: true },
                          { rotulo: 'Reativar empresa', icone: <Power />, onClick: () => void reativarEmpresa(e), oculto: ativa },
                          { rotulo: 'Separar em conta própria', icone: <LogOut />, onClick: () => void separar(e), perigo: true },
                        ]}
                      />
                    )}
                  </div>
                  </React.Fragment>
                );
              })}
              <p className="texto-aux">Os usuários e perfis de cada empresa quem cuida é o assinante, em Pessoas e acessos.</p>
            </section>
              </>
            )}

            {aba === 'historico' && (
              <>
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
              </>
            )}
          </div>
        )}
      </Janela>
      {/* Cadastro em janela própria (modelo B), fora da ficha pelo mesmo motivo das outras janelas */}
      {editandoCad && f && (
        <Janela titulo={`Cadastro de ${f.nome}`} icone={<Pencil />} tamanho="g" onFechar={fecharCadastro}>
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (ocupado) return;
                // só o CNPJ mudado agora: um antigo inválido não trava a edição do resto
                if (cad.cnpj.trim() && cad.cnpj !== (f.cnpj || '') && !cnpjValido(cad.cnpj)) return setErro('CNPJ inválido: confira os 14 números.');
                void fazer(() => salvarConta(contaId, cad), 'Cadastro salvo.').then((ok) => ok && setEditandoCad(false));
              }}
            >
              {linhaEndereco(f) && (
                <p className="flex items-start gap-2 text-slate-700">
                  <MapPin className="ico-sm mt-0.5 shrink-0" /> {linhaEndereco(f)}
                </p>
              )}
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
                    {k === 'cnpj' ? (
                      <CampoCnpj id={`fc-${k}`} value={cad[k]} onChange={(v) => setCad({ ...cad, [k]: v })} onAchado={(x) => setCad((c) => ({ ...c, ...soVazios(c, enderecoDoCnpj(x)) }))} />
                    ) : k === 'telefone' || k === 'financeiroTelefone' ? (
                      <CampoMascara id={`fc-${k}`} tipo="telefone" value={cad[k]} onChange={(v) => setCad({ ...cad, [k]: v })} />
                    ) : (
                      <input id={`fc-${k}`} type={k === 'email' || k === 'financeiroEmail' ? 'email' : 'text'} value={cad[k]} onChange={(e) => setCad({ ...cad, [k]: e.target.value })} required={k === 'nome'} className="campo" />
                    )}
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
                  <CamposEndereco prefixo="fc" valor={cad} aplicar={(fn) => setCad((c) => ({ ...c, ...fn(c) }))} />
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
              {/* a ficha fica escondida atrás desta janela: o erro precisa aparecer aqui */}
              {erro && <p className="erro">{erro}</p>}
              <button type="submit" disabled={ocupado} className="btn btn-primario">
                <Pencil /> Salvar cadastro
              </button>
            </form>
        </Janela>
      )}
      {/* Fora da ficha: no caminho, a ficha fica escondida enquanto esta janela está aberta
          (dentro dela, a janela sumia junto e o botão parecia não fazer nada) */}
      {trocandoAssinante && empresaDoAssinante && (
        <EscolherQuemAssume
          empresa={empresaDoAssinante}
          assinante={{ substituir: assinantes.map((a) => a.colaborador_id) }}
          onFechar={() => setTrocandoAssinante(false)}
          onFeito={(r) => {
            setTrocandoAssinante(false);
            if (r.senha && r.email) setSenha({ email: r.email, senha: r.senha });
            void ler().then(onMudou);
            if (r.aviso) setErro(r.aviso);
            else setAviso(`${r.nome} agora é o assinante da conta.`);
          }}
        />
      )}
      {/* Fora da ficha: no caminho, a ficha fica escondida enquanto o pagamento está aberto */}
      {pagando && f && (
        <FormPagamento
          ficha={f}
          onFechar={() => setPagando(false)}
          onSalvo={(texto) => {
            setPagando(false);
            setErro('');
            onMudou();
            void ler().then(
              () => setAviso(texto),
              () => setErro(`${texto} Não foi possível atualizar a ficha: reabra-a antes de registrar outro pagamento.`)
            );
          }}
        />
      )}
    </>
  );
};

// ---------------------------------------------------------------------------------------------
// Planos
// ---------------------------------------------------------------------------------------------
const FormPlano: React.FC<{
  plano: Plano | null;
  onFechar: () => void;
  onSalvo: () => void;
  /** plano gravado, mas a parte do site falhou: a lista precisa reler */
  onParcial: () => void;
}> = ({ plano, onFechar, onSalvo, onParcial }) => {
  const [p, setP] = useState({
    nome: plano?.nome || '',
    preco_assento: plano?.preco_assento ?? 0,
    minimo_assentos: plano?.minimo_assentos ?? 1,
    volume_a_partir: plano?.volume_a_partir ?? null,
    volume_desconto: plano?.volume_desconto ?? null,
    ativo: plano?.ativo ?? true,
  });
  // Seção 47: o que aparece no site
  const [site, setSite] = useState({
    descricao: plano?.descricao || '',
    inclui: (plano?.inclui || []).join('\n'),
    destaque: plano?.destaque ?? false,
    visivel_site: plano?.visivel_site ?? false,
    limite_empresas: plano ? plano.limite_empresas : 1,
  });
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const exemplo = valorEstimado(Math.max(p.minimo_assentos, 20), p);
  const [inicial] = useState(() => JSON.stringify([p, site]));
  const pendencias = JSON.stringify([p, site]) !== inicial ? ['Plano não salvo'] : [];
  useRegistrarPendencias('plataforma-plano', pendencias);
  const fechar = () => {
    if (!salvando) void confirmarDescarte(pendencias).then((ok) => ok && onFechar());
  };
  // plano novo já gravado: um segundo "Salvar" edita esse, em vez de criar outro
  const idGravado = useRef(plano?.id);
  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (salvando) return;
    setSalvando(true);
    setErro('');
    // o teste grátis do site cria a conta nesse plano
    if (plano?.id === 'profissional' && plano.ativo && !p.ativo) {
      const ok = await confirmar({
        titulo: `Tirar o plano ${plano.nome} de venda`,
        mensagem: 'O teste grátis do site usa este plano. Fora de venda, todo pedido de teste passa a ser recusado.',
        confirmar: 'Tirar de venda',
        cancelar: 'Voltar',
        perigo: true,
      });
      if (!ok) return setSalvando(false);
    }
    try {
      idGravado.current = await salvarPlano({ ...p, id: idGravado.current });
      await salvarPlanoSite(idGravado.current, { ...site, inclui: site.inclui.split('\n') });
      onSalvo();
    } catch (err) {
      setErro(mensagemDeErro(err));
      setSalvando(false);
      if (idGravado.current) onParcial();
    }
  };
  return (
    <Janela
      titulo={plano ? `Plano ${plano.nome}` : 'Novo plano'}
      subtitulo="Cobrança por assento: pessoa gerenciada (colaborador não desligado, sem contar externos), somando todas as empresas da conta."
      icone={<Globe />}
      onFechar={fechar}
      rodape={
        <div className="ml-auto flex gap-2">
          <button type="button" onClick={fechar} disabled={salvando} className="btn btn-secundario">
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
            Preço por assento/mês
          </label>
          <CampoMoeda id="pl-preco" valor={p.preco_assento} onMudar={(v) => setP({ ...p, preco_assento: v ?? 0 })} />
        </div>
        <div>
          <label htmlFor="pl-minimo" className="rotulo">
            Mínimo de assentos cobrados
          </label>
          <input
            id="pl-minimo"
            type="number"
            min={1}
            required
            value={p.minimo_assentos}
            onChange={(e) =>
              setP({
                ...p,
                minimo_assentos: Math.max(1, Number(e.target.value) || 1),
              })
            }
            className="campo"
          />
        </div>
        <fieldset className="grid grid-cols-2 gap-2 md:col-span-2">
          <legend className="rotulo">Desconto por volume (opcional)</legend>
          <input
            aria-label="Desconto a partir de quantos assentos"
            type="number"
            min={2}
            value={p.volume_a_partir ?? ''}
            placeholder="A partir de (assentos)"
            onChange={(e) =>
              setP({
                ...p,
                volume_a_partir: e.target.value ? Math.max(2, Number(e.target.value)) : null,
              })
            }
            className="campo"
          />
          <input
            aria-label="Percentual de desconto por volume"
            type="number"
            min={0.5}
            max={99}
            step="0.5"
            value={p.volume_desconto ?? ''}
            placeholder="Desconto (%)"
            onChange={(e) =>
              setP({
                ...p,
                volume_desconto: e.target.value ? Number(e.target.value) : null,
              })
            }
            className="campo"
          />
        </fieldset>
        <p className="texto-aux md:col-span-2">
          Exemplo com {Math.max(p.minimo_assentos, 20)} pessoas: {exemplo.cobrados} × {formatCurrency(exemplo.faixa)} ={' '}
          <strong className="text-slate-900">{formatCurrency(exemplo.valor)}/mês</strong>. Contas com menos de {p.minimo_assentos} pessoas pagam o mínimo.
        </p>
        <label className="inline-flex items-center gap-2 self-end">
          <input type="checkbox" checked={p.ativo} onChange={(e) => setP({ ...p, ativo: e.target.checked })} /> À venda para contas novas
        </label>
        <div>
          <label htmlFor="pl-empresas" className="rotulo">
            Limite de empresas na conta
          </label>
          <input
            id="pl-empresas"
            type="number"
            min={1}
            value={site.limite_empresas ?? ''}
            placeholder="Sem limite"
            onChange={(e) => setSite({ ...site, limite_empresas: e.target.value ? Math.max(1, Number(e.target.value)) : null })}
            className="campo"
          />
        </div>
        <fieldset className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 md:col-span-2">
          <legend className="rotulo">No site (cartão do plano na página inicial)</legend>
          <div className="flex flex-wrap gap-4">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={site.visivel_site} onChange={(e) => setSite({ ...site, visivel_site: e.target.checked })} /> Mostrar no site
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={site.destaque} onChange={(e) => setSite({ ...site, destaque: e.target.checked })} /> Selo de destaque no site
            </label>
          </div>
          <div>
            <label htmlFor="pl-descricao" className="rotulo">
              Frase do cartão
            </label>
            <input id="pl-descricao" maxLength={200} value={site.descricao} onChange={(e) => setSite({ ...site, descricao: e.target.value })} className="campo" />
          </div>
          <div>
            <label htmlFor="pl-inclui" className="rotulo">
              O que inclui (um item por linha)
            </label>
            <textarea id="pl-inclui" rows={4} value={site.inclui} onChange={(e) => setSite({ ...site, inclui: e.target.value })} className="campo" />
          </div>
          <p className="texto-aux">
            Sem preço, o site mostra "Sob consulta". Preço novo vale só para novas assinaturas: quem já assinou mantém o preço travado (reajuste uma conta na ficha dela).
          </p>
        </fieldset>
        {erro && <p className="erro md:col-span-2">{erro}</p>}
      </form>
    </Janela>
  );
};

// ---------------------------------------------------------------------------------------------
// Seção 47 · Dados do fornecedor (lidos pelas páginas legais: Termos, Privacidade e Acordo)
// ---------------------------------------------------------------------------------------------
const CAMPOS_FORNECEDOR: { k: keyof Fornecedor; rotulo: string; tipo?: string; largo?: boolean }[] = [
  { k: 'razao_social', rotulo: 'Razão social' },
  { k: 'nome_fantasia', rotulo: 'Nome comercial (padrão: Nexus)' },
  { k: 'cnpj', rotulo: 'CNPJ' },
  { k: 'foro', rotulo: 'Foro (cidade/UF)' },
  { k: 'endereco', rotulo: 'Endereço completo', largo: true },
  { k: 'encarregado_nome', rotulo: 'Encarregado de dados (DPO)' },
  { k: 'encarregado_email', rotulo: 'E-mail do encarregado', tipo: 'email' },
  { k: 'suporte_email', rotulo: 'E-mail de suporte', tipo: 'email' },
];
const FORNECEDOR_VAZIO: Fornecedor = {
  razao_social: null,
  nome_fantasia: null,
  cnpj: null,
  endereco: null,
  foro: null,
  encarregado_nome: null,
  encarregado_email: null,
  suporte_email: null,
};

const DadosFornecedor: React.FC = () => {
  const [f, setF] = useState<Fornecedor | null>(null);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [salvando, setSalvando] = useState(false);
  // CEP só ajuda a achar o endereço: não tem coluna própria, entra no texto do endereço
  const [cep, setCep] = useState('');
  const [salvo, setSalvo] = useState<Fornecedor | null>(null);
  useRegistrarPendencias('plataforma-fornecedor', f && salvo && JSON.stringify(f) !== JSON.stringify(salvo) ? ['Dados do fornecedor não salvos'] : []);
  useEffect(() => {
    lerFornecedor().then(
      (x) => {
        const lido = { ...FORNECEDOR_VAZIO, ...(x || {}) };
        setF(lido);
        setSalvo(lido);
      },
      (err: unknown) => setErro(/PGRST202|fornecedor_publico/i.test(mensagemDeErro(err)) ? 'Rode o SQL da seção 47 (planos no site e textos legais) para editar estes dados.' : mensagemDeErro(err))
    );
  }, []);
  if (!f) return erro ? <p className="erro">{erro}</p> : <Carregando linhas={3} />;
  const faltam = CAMPOS_FORNECEDOR.filter((c) => c.k !== 'nome_fantasia' && !f[c.k]?.trim()).length;
  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    setErro('');
    setAviso('');
    try {
      await salvarFornecedor(f);
      setSalvo(f);
      setAviso('Dados salvos. As páginas Termos de uso, Política de privacidade e Acordo de tratamento já mostram os dados novos.');
    } catch (err) {
      setErro(mensagemDeErro(err));
    } finally {
      setSalvando(false);
    }
  };
  return (
    <form onSubmit={salvar} className="cartao space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="secao-titulo">Dados do fornecedor nos textos legais</h3>
        <span className="flex flex-wrap gap-3 text-sm">
          {['termos', 'privacidade', 'dpa'].map((d) => (
            <a key={d} href={`/${d}`} target="_blank" rel="noopener" className="link">
              {d === 'termos' ? 'Termos de uso' : d === 'privacidade' ? 'Política de privacidade' : 'Acordo de tratamento'}
            </a>
          ))}
        </span>
      </div>
      {faltam > 0 && (
        <p className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
          <AlertTriangle className="ico-sm shrink-0" /> {faltam} {faltam === 1 ? 'campo vazio aparece' : 'campos vazios aparecem'} como "[a definir]" nas páginas legais.
        </p>
      )}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {CAMPOS_FORNECEDOR.map((c) => (
          <div key={c.k} className={c.largo ? 'md:col-span-2' : ''}>
            <label htmlFor={`fn-${c.k}`} className="rotulo">
              {c.rotulo}
            </label>
            {c.k === 'cnpj' ? (
              <CampoCnpj
                id={`fn-${c.k}`}
                value={f.cnpj || ''}
                onChange={(v) => setF({ ...f, cnpj: v })}
                onAchado={(x) =>
                  setF((v) =>
                    v && {
                      ...v,
                      razao_social: v.razao_social?.trim() ? v.razao_social : x.razaoSocial,
                      endereco: v.endereco?.trim() ? v.endereco : x.endereco || null,
                      foro: v.foro?.trim() ? v.foro : [x.cidade, x.uf].filter(Boolean).join('/') || null,
                    }
                  )
                }
              />
            ) : (
              <input id={`fn-${c.k}`} type={c.tipo || 'text'} value={f[c.k] || ''} onChange={(e) => setF({ ...f, [c.k]: e.target.value })} className="campo" />
            )}
            {c.k === 'endereco' && (
              <div className="mt-2 max-w-xs">
                <label htmlFor="fn-cep" className="rotulo">
                  CEP (preenche o endereço completo)
                </label>
                <CampoCep
                  id="fn-cep"
                  value={cep}
                  onChange={setCep}
                  onAchado={(d) =>
                    setF((v) =>
                      v && {
                        ...v,
                        endereco: [[d.endereco, d.bairro].filter(Boolean).join(' - '), [d.cidade, d.uf].filter(Boolean).join('/')].filter(Boolean).join(', '),
                        foro: v.foro?.trim() ? v.foro : [d.cidade, d.uf].filter(Boolean).join('/') || null,
                      }
                    )
                  }
                />
                <p className="ajuda">Complete com número e complemento no campo acima.</p>
              </div>
            )}
          </div>
        ))}
      </div>
      {aviso && (
        <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-900">
          {aviso}
        </p>
      )}
      {erro && <p className="erro">{erro}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="texto-aux">Os textos são um rascunho: passe por revisão de um advogado antes de vender.</p>
        <button type="submit" disabled={salvando} className="btn btn-primario">
          {salvando ? 'Salvando…' : 'Salvar dados'}
        </button>
      </div>
    </form>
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
  const [filtroPlano, setFiltroPlano] = useState('');
  const [falhaCarga, setFalhaCarga] = useState(false);
  const { podeDescartarPendencias } = useApp();
  const mudarAba = async (a: Aba) => {
    if (aba === 'fornecedor' && a !== aba && !(await podeDescartarPendencias())) return;
    setAba(a);
  };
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
    setFalhaCarga(false);
  };
  const falhou = (err: unknown) => {
    setErro(/PGRST202|plataforma_resumo|planos/i.test(mensagemDeErro(err)) ? 'Rode o SQL da 13.4 (painel da plataforma) para ver o painel.' : mensagemDeErro(err));
    setFalhaCarga(true);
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
    setFiltroPlano('');
    setAba('contas');
  };

  const visiveis = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return (contas || []).filter((c) => (filtro === 'todas' || c.situacao === filtro) && (!filtroPlano || c.plano === filtroPlano) && (!t || [c.nome, c.responsavel, c.email, c.id].some((x) => x?.toLowerCase().includes(t))));
  }, [contas, filtro, filtroPlano, busca]);

  // Teto de cadastros pelo site: sem o aviso (ou sem o SQL), o painel segue normal
  const [tetoEm, setTetoEm] = useState<string | null>(null);
  useEffect(() => {
    alertaCadastro().then(setTetoEm, () => setTetoEm(null));
  }, []);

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
        onMudar={(a) => void mudarAba(a)}
        itens={[
          { id: 'geral', rotulo: 'Visão geral' },
          { id: 'contas', rotulo: 'Contas', contador: clientes },
          { id: 'planos', rotulo: 'Planos' },
          {
            id: 'contatos',
            rotulo: 'Contatos do site',
            contador: resumo?.contatos_pendentes,
          },
          { id: 'fornecedor', rotulo: 'Fornecedor e termos' },
        ]}
      />
      {erro && (
        <p className="erro">
          {erro}{' '}
          {falhaCarga && (
            <button type="button" className="link" onClick={() => void carregar()}>
              Tentar de novo
            </button>
          )}
        </p>
      )}
      {tetoEm && (
        <div role="alert" className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
          <AlertTriangle className="ico-sm shrink-0" />
          <span>Teste grátis: o limite de cadastros por hora foi atingido em {formatDateTime(tetoEm)} e novos pedidos foram recusados.</span>
        </div>
      )}
      {operadas.map((e) => (
        <div key={e.empresa_id} role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
          <AlertTriangle className="ico-sm shrink-0" />
          <span className="flex-1">
            Este login também opera {e.empresa_nome}. O login da plataforma deve ficar só no painel.
            {!e.outro_admin &&
              ' Antes de tirá-lo, a empresa precisa de outro Administrador da T.I.: se for a principal, abra a conta e use "Escolher o assinante" ou "Trocar o assinante"; numa gerenciada, quem inclui é o assinante, em Pessoas e acessos.'}
          </span>
          {!e.outro_admin && (
            <button type="button" onClick={() => setAberta(e.conta_id)} className="btn btn-sm btn-primario">
              <Building2 /> Abrir a conta
            </button>
          )}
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
            {/* 13.5 (modelo A + B): resumo da receita por assento e contas por situação */}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <NumeroPainel
                rotulo="Receita estimada/mês"
                valor={formatCurrency(resumo.receita_estimada)}
                detalhe="Ativas e em atraso, por assento"
                icone={Wallet}
                cor={COR_ASSUNTO.gasto}
                onAbrir={() => verContas('ativa')}
              />
              <NumeroPainel
                rotulo="Assentos cobrados"
                valor={resumo.assentos_cobrados.toLocaleString('pt-BR')}
                detalhe={`Em teste: ${formatCurrency(resumo.receita_potencial)}/mês possíveis`}
                icone={Users}
                cor={COR_ASSUNTO.pessoa}
                onAbrir={() => verContas('ativa')}
              />
              <NumeroPainel
                rotulo="Pedidos dos clientes"
                valor={String(resumo.pedidos.length)}
                detalhe="Quero assinar e cancelamentos"
                icone={Inbox}
                cor={COR_ASSUNTO.pedido}
                tom={resumo.pedidos.length ? 'atencao' : undefined}
                onAbrir={() => document.getElementById('pedidos-assinatura')?.scrollIntoView({ behavior: 'smooth' })}
              />
              <NumeroPainel
                rotulo="Contatos sem atendimento"
                valor={resumo.contatos_pendentes.toLocaleString('pt-BR')}
                detalhe="Mensagens do site"
                icone={MessageSquare}
                cor={COR_ASSUNTO.prazo}
                tom={resumo.contatos_pendentes ? 'atencao' : undefined}
                onAbrir={() => setAba('contatos')}
              />
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
              {(
                [
                  ['teste', resumo.contas_teste, undefined, FlaskConical, COR_ASSUNTO.prazo],
                  ['teste_vencido', resumo.contas_teste_vencido, 'atencao', Hourglass, COR_ASSUNTO.fornecedor],
                  ['ativa', resumo.contas_ativas, undefined, CheckCircle2, COR_ALERTA.ok],
                  ['em_atraso', resumo.contas_em_atraso, 'atencao', Clock, COR_ASSUNTO.fornecedor],
                  ['atraso_so_leitura', resumo.contas_atraso_so_leitura, 'problema', Lock, COR_ASSUNTO.fornecedor],
                  ['suspensa', resumo.contas_suspensas, 'problema', Ban, COR_ASSUNTO.fornecedor],
                  ['cancelada', resumo.contas_canceladas, undefined, XCircle, COR_ASSUNTO.fornecedor],
                ] as [SituacaoConta, number, 'atencao' | 'problema' | undefined, LucideIcon, string][]
              ).map(([s, n, tom, icone, cor]) => (
                <NumeroPainel key={s} rotulo={ROTULO_SITUACAO[s]} valor={String(n)} icone={icone} cor={cor} tom={n ? tom : undefined} onAbrir={() => verContas(s)} />
              ))}
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <section id="pedidos-assinatura" className="cartao p-4">
                <h3 className="secao-titulo">Pedidos dos clientes</h3>
                {resumo.pedidos.length === 0 ? (
                  <p className="texto-aux mt-2">
                    Nenhum pedido aberto. Quando um cliente clica em "Quero assinar" ou pede o cancelamento em Minha conta, o pedido aparece aqui.
                  </p>
                ) : (
                  <ul className="mt-2 divide-y divide-slate-100">
                    {resumo.pedidos.map((p) => (
                      <li key={p.id}>
                        <button type="button" onClick={() => setAberta(p.conta_id)} className="flex w-full items-center justify-between gap-2 py-2 text-left hover:text-blue-700">
                          <span>
                            {p.conta_nome}{' '}
                            <span className="texto-aux">
                              ·{' '}
                              {p.tipo === 'assinar'
                                ? `quer assinar · ${p.assentos} ${p.assentos === 1 ? 'assento em uso' : 'assentos em uso'}`
                                : p.tipo === 'trocar_plano'
                                  ? (p.observacao || 'quer trocar de plano').replace(/^Trocar/, 'quer trocar')
                                  : 'pediu cancelamento'}{' '}
                              ·{' '}
                              {formatDate(p.criado_em)}
                            </span>
                          </span>
                          <span className="whitespace-nowrap">{p.tipo === 'assinar' ? `${formatCurrency(p.valor)} · Registrar pagamento` : 'Abrir a conta'}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section className="cartao p-4">
                <h3 className="secao-titulo">Pagamentos em atraso</h3>
                {resumo.atrasadas.length === 0 ? (
                  <p className="texto-aux mt-2">Nenhuma conta com pagamento atrasado.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-slate-100">
                    {resumo.atrasadas.map((c) => (
                      <li key={c.id}>
                        <button type="button" onClick={() => setAberta(c.id)} className="flex w-full items-center justify-between gap-2 py-2 text-left hover:text-blue-700">
                          <span>
                            {c.nome}{' '}
                            <span className="texto-aux">
                              · {c.dias_atraso} dias · pago até {formatDate(c.pago_ate)}
                            </span>
                          </span>
                          <SeloSituacao s={c.situacao} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
            <p className="texto-aux">
              {resumo.empresas.toLocaleString('pt-BR')} empresas ativas · {resumo.usuarios.toLocaleString('pt-BR')} usuários com login · {resumo.ativos.toLocaleString('pt-BR')}{' '}
              ativos cadastrados em todas as contas.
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
            <select aria-label="Filtrar por plano" value={filtroPlano} onChange={(e) => setFiltroPlano(e.target.value)} className="campo w-auto">
              <option value="">Todos os planos</option>
              {planos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </select>
          </div>
          {!contas ? (
            !falhaCarga && <Carregando linhas={4} />
          ) : visiveis.length === 0 ? (
            <Vazio titulo="Nenhuma conta" icone={<Building2 className="ico-lg" />}>
              {filtro === 'todas' && !filtroPlano && !busca ? 'Crie a primeira conta com "Nova conta".' : 'Nenhuma conta com este filtro.'}
            </Vazio>
          ) : (
            <div className="cartao-tabela">
              <table className="tabela tabela-cartoes">
                <thead>
                  <tr>
                    <th>Conta</th>
                    <th>Plano</th>
                    <th>Situação</th>
                    <th className="num">Assentos</th>
                    <th className="num">Estimado/mês</th>
                    <th>Pago até</th>
                    <th className="num">Empresas</th>
                    <th>Último acesso</th>
                  </tr>
                </thead>
                <tbody>
                  {visiveis.map((c) => (
                    <tr key={c.id} className="cursor-pointer" onClick={() => setAberta(c.id)}>
                      <td data-label="Conta">
                        <span className="block font-semibold text-slate-900">
                          {c.nome}
                          {c.parecidas > 0 && (
                            <span className="selo selo-atencao ml-1" title="Outra conta com o mesmo domínio ou CNPJ">
                              Possível repetida
                            </span>
                          )}
                        </span>
                        <span className="texto-aux block">{[c.responsavel, c.email].filter(Boolean).join(' · ') || (c.origem === 'interno' ? 'Conta da plataforma' : '')}</span>
                      </td>
                      <td data-label="Plano">{c.plano_nome || c.plano}</td>
                      <td data-label="Situação" className="whitespace-nowrap">
                        <SeloSituacao s={c.situacao} ate={c.teste_ate} />
                        {c.pedido?.includes('assinar') && <span className="selo selo-info ml-1">Pediu para assinar</span>}
                        {c.pedido?.includes('cancelar') && <span className="selo selo-problema ml-1">Pediu cancelamento</span>}
                      </td>
                      <td data-label="Assentos" className="num whitespace-nowrap">
                        {c.assentos.toLocaleString('pt-BR')}
                      </td>
                      <td data-label="Estimado/mês" className="num whitespace-nowrap">
                        {c.origem === 'interno' ? 'Conta da plataforma' : formatCurrency(c.valor_estimado)}
                      </td>
                      <td data-label="Pago até">{c.pago_ate ? formatDate(c.pago_ate) : <span className="texto-aux">Sem pagamento</span>}</td>
                      <td data-label="Empresas" className="num whitespace-nowrap">
                        {c.empresas}
                      </td>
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
                <th className="num">Preço por assento</th>
                <th className="num">Mínimo cobrado</th>
                <th>Desconto por volume</th>
                <th className="num">Contas</th>
                <th>Venda</th>
              </tr>
            </thead>
            <tbody>
              {planos.map((p) => {
                const interno = p.id === 'interno';
                return (
                  <tr key={p.id} className={interno ? 'opacity-60' : 'cursor-pointer'} onClick={() => !interno && setEditandoPlano(p)}>
                    <td data-label="Plano" className="font-semibold text-slate-900">
                      {p.nome}
                    </td>
                    <td data-label="Preço por assento" className="num">
                      {interno ? 'Sem cobrança' : p.preco_assento ? `${formatCurrency(p.preco_assento)}/mês` : <span className="selo selo-atencao">Sem preço definido</span>}
                    </td>
                    <td data-label="Mínimo cobrado" className="num">
                      {interno ? 'Sem cobrança' : `${p.minimo_assentos} ${p.minimo_assentos === 1 ? 'assento' : 'assentos'}`}
                    </td>
                    <td data-label="Desconto por volume">
                      {p.volume_a_partir ? `${p.volume_desconto}% a partir de ${p.volume_a_partir} assentos` : <span className="texto-aux">Sem desconto por volume</span>}
                    </td>
                    <td data-label="Contas" className="num" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="link"
                        onClick={() => {
                          setBusca('');
                          setFiltro('todas');
                          setFiltroPlano(p.id);
                          setAba('contas');
                        }}
                      >
                        {(contas || []).filter((c) => c.plano === p.id).length}
                      </button>
                    </td>
                    <td data-label="Venda">
                      {interno ? 'Conta da plataforma' : p.ativo ? <span className="selo selo-ok">À venda</span> : <span className="selo selo-neutro">Fora de venda</span>}
                      {!interno && p.visivel_site && <span className="selo selo-info ml-1">No site{p.destaque ? ' · destaque' : ''}</span>}
                      {!interno && <span className="texto-aux block">{p.limite_empresas ? `Até ${p.limite_empresas} ${p.limite_empresas === 1 ? 'empresa' : 'empresas'}` : 'Empresas sem limite'}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {aba === 'fornecedor' && <DadosFornecedor />}

      {aba === 'contatos' && <ContatosSite versao={versaoContatos} onConverter={(c) => setNova({ contato: c })} onMudou={() => void carregar()} />}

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
      {aberta && <FichaDaConta key={aberta} contaId={aberta} planos={planos} onFechar={() => setAberta(null)} onMudou={() => void carregar()} onAbrirConta={setAberta} />}
      {editandoPlano && (
        <FormPlano
          plano={editandoPlano === 'novo' ? null : editandoPlano}
          onFechar={() => setEditandoPlano(null)}
          onParcial={() => void carregar()}
          onSalvo={() => {
            setEditandoPlano(null);
            void carregar();
          }}
        />
      )}
    </div>
  );
};
