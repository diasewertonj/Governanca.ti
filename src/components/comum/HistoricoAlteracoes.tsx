import React, { useEffect, useState } from 'react';
import { History } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { fetchEventosCadastroDb } from '../../services/supabaseDb.ts';
import type { EventoCadastro } from '../../types/index.ts';
import { descreverMudancaAssentos } from '../../utils/historicoAlteracoes.ts';
import { ROTULO_PAPEL } from '../../utils/papeis.ts';
import type { UserRole } from '../../types/index.ts';
import { Vazio } from '../ui/Tela.tsx';

/** Campos técnicos que não interessam a quem lê o histórico */
const IGNORAR = new Set(['id', 'criado_em', 'criado_por', 'colaboradores_ids', 'autor_nome']);

const ROTULO_CAMPO: Record<string, string> = {
  nome: 'Nome',
  fornecedor_id: 'Fornecedor',
  valor: 'Valor',
  valor_mensal: 'Valor',
  inicio: 'Início',
  fim: 'Fim',
  data_renovacao: 'Renovação',
  status: 'Situação',
  forma_cobranca: 'Como é pago',
  periodicidade: 'Periodicidade',
  tipo_cobranca: 'Periodicidade',
  numero: 'Número',
  descricao: 'Descrição',
  assentos_totais: 'Assentos',
  vencimento: 'Vencimento',
  competencia: 'Competência',
  pago_em: 'Pago em',
  encerramento_motivo: 'Motivo do encerramento',
  fabricante: 'Fabricante',
  comprado_direto: 'Comprado direto',
  centro_custo: 'Setor que paga',
  categoria_despesa: 'Categoria',
  responsavel_id: 'Responsável',
  tipo_licenciamento: 'Tipo de licenciamento',
  anexo_nome: 'Anexo',
  dia_vencimento: 'Dia do vencimento',
  forma_pagamento: 'Forma de pagamento',
  renovacao_automatica: 'Renovação automática',
  aviso_cancelamento_dias: 'Avisar (dias antes)',
  preco_por_assento: 'Preço por assento',
  valor_assento: 'Valor por assento',
  url_painel: 'Painel de administração',
  observacoes: 'Observações',
  cnpj: 'CNPJ',
  contato: 'Contato',
  telefone: 'Telefone',
  email: 'E-mail',
  site: 'Site',
  endereco: 'Endereço',
  cidade: 'Cidade',
  uf: 'UF',
  cep: 'CEP',
  tipo: 'Tipo',
  banco: 'Banco',
  agencia: 'Agência',
  conta: 'Conta',
  chave_pix: 'Chave Pix',
  ativo: 'Ativo',
  fornecedor: 'Fornecedor',
  sla: 'SLA',
  contato_suporte: 'Contato de suporte',
  reajuste_indice: 'Índice de reajuste',
  reajuste_mes: 'Mês do reajuste',
  multa_cancelamento: 'Multa de cancelamento',
  unidade_id: 'Unidade',
  renovado_de: 'Renovado de',
  // Lote 2: registro de quem mudou perfil/permissões (entidade colaboradores)
  role: 'Perfil de acesso',
  papel_empresa: 'Permissão na empresa',
  responsavel_conta: 'Responsável pela conta',
  empresa: 'Empresa',
};

const ROTULO_ACAO: Record<EventoCadastro['acao'], { texto: string; selo: string }> = {
  criado: { texto: 'Criado', selo: 'selo-ok' },
  alterado: { texto: 'Alterado', selo: 'selo-info' },
  excluido: { texto: 'Excluído', selo: 'selo-problema' },
};

const mostrar = (v: unknown, campo?: string) => {
  if ((campo === 'role' || campo === 'papel_empresa') && typeof v === 'string' && v in ROTULO_PAPEL)
    return ROTULO_PAPEL[v as UserRole];
  if ((campo === 'role' || campo === 'papel_empresa') && (v === null || v === undefined || v === '')) return 'Sem acesso';
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'sim' : 'não';
  if (typeof v === 'object') return JSON.stringify(v);
  const t = String(v);
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) {
    const d = new Date(`${t.slice(0, 10)}T12:00:00`);
    if (!Number.isNaN(d.getTime())) return d.toLocaleDateString('pt-BR');
  }
  return t;
};

/**
 * Seção 6 · Histórico de alterações de um cadastro (quem, quando, antes → depois).
 * Carrega só ao abrir. Só a T.I. lê (RLS). Na demonstração não há histórico.
 * `semBotao`: já abre carregado (aba "Histórico" das fichas).
 */
export const HistoricoAlteracoes: React.FC<{ entidade: string; registro: string; semBotao?: boolean }> = ({
  entidade,
  registro,
  semBotao = false,
}) => {
  const { employees, fornecedores, isSupabaseConnected } = useApp();
  const [aberto, setAberto] = useState(semBotao);
  const [eventos, setEventos] = useState<EventoCadastro[] | null>(null);

  // Aba "Histórico": carrega ao montar (a aba só monta quando é aberta)
  useEffect(() => {
    if (!semBotao) return;
    let vivo = true;
    void fetchEventosCadastroDb(entidade, registro).then((lista) => {
      if (vivo) setEventos(lista);
    });
    return () => {
      vivo = false;
    };
  }, [semBotao, entidade, registro]);

  const abrir = async () => {
    setAberto(!aberto);
    if (!aberto && eventos === null) setEventos(await fetchEventosCadastroDb(entidade, registro));
  };
  const nome = (id?: string, autorNome?: unknown) =>
    employees.find((e) => e.id === id)?.nome ||
    (typeof autorNome === 'string' && autorNome ? autorNome : id ? 'Pessoa de outra empresa ou removida' : 'Sistema');

  const lista = (
    <div className="space-y-2">
      {!isSupabaseConnected && <Vazio>Na demonstração o histórico não é gravado.</Vazio>}
      {isSupabaseConnected && eventos === null && <p className="texto-aux">Carregando histórico…</p>}
      {eventos && eventos.length === 0 && isSupabaseConnected && <Vazio>Nenhuma alteração registrada.</Vazio>}
      {eventos && eventos.length > 0 && (
        <ol className="cartao divide-y divide-slate-100">
          {eventos.map((ev) => {
            const acao = ROTULO_ACAO[ev.acao];
            const campos =
              ev.acao === 'alterado' && ev.depois ? Object.keys(ev.depois).filter((k) => !IGNORAR.has(k)) : [];
            // Alocar/liberar assento muda colaboradores_ids: descrever o evento
            // (antes o histórico mostrava só "Alterado", sem dizer o quê)
            const assentos =
              ev.acao === 'alterado'
                ? descreverMudancaAssentos(ev.antes?.colaboradores_ids, ev.depois?.colaboradores_ids, (id) =>
                    nome(id) === 'Sistema' ? 'pessoa removida do cadastro' : nome(id)
                  )
                : [];
            const criadoNome = ev.acao === 'criado' ? (ev.depois?.nome as string | undefined) : undefined;
            // Contrato criado por renovação: o histórico diz de onde veio
            const renovadoDe =
              ev.acao === 'criado' && ev.depois?.renovado_de
                ? `Renovado do contrato anterior${ev.depois?.numero ? ` (${String(ev.depois.numero)})` : ''} — vigência ${mostrar(ev.depois?.inicio)} a ${mostrar(ev.depois?.fim)}`
                : undefined;
            return (
              <li key={ev.id} className="space-y-1 px-4 py-3">
                <p className="flex flex-wrap items-center gap-2 text-slate-600">
                  <span className={`selo ${acao?.selo || 'selo-neutro'}`}>{acao?.texto || ev.acao}</span>
                  <span className="font-semibold text-slate-900">{nome(ev.por, ev.depois?.autor_nome ?? ev.antes?.autor_nome)}</span>
                  <span>{new Date(ev.em).toLocaleString('pt-BR')}</span>
                </p>
                {(criadoNome || renovadoDe || assentos.length > 0) && (
                  <ul className="space-y-0.5 text-slate-700">
                    {criadoNome && <li className="font-semibold text-slate-900">{criadoNome}</li>}
                    {renovadoDe && <li className="font-semibold text-slate-900">{renovadoDe}</li>}
                    {assentos.map((texto) => (
                      <li key={texto} className="font-semibold text-slate-900">
                        {texto}
                      </li>
                    ))}
                  </ul>
                )}
                {campos.length > 0 && (
                  <ul className="space-y-0.5 text-slate-700">
                    {campos.map((k) => (
                      <li key={k} className="break-words">
                        <span className="text-slate-500">{ROTULO_CAMPO[k] || k}:</span>{' '}
                        {mostrar(
                          k === 'responsavel_id'
                            ? employees.find((e) => e.id === ev.antes?.[k])?.nome || ev.antes?.[k]
                            : k === 'fornecedor_id'
                              ? fornecedores.find((f) => f.id === ev.antes?.[k])?.nome || ev.antes?.[k]
                              : ev.antes?.[k],
                          k
                        )}{' '}
                        →{' '}
                        <span className="font-semibold text-slate-900">
                          {mostrar(
                            k === 'responsavel_id'
                              ? employees.find((e) => e.id === ev.depois?.[k])?.nome || ev.depois?.[k]
                              : k === 'fornecedor_id'
                                ? fornecedores.find((f) => f.id === ev.depois?.[k])?.nome || ev.depois?.[k]
                                : ev.depois?.[k],
                            k
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {ev.acao === 'alterado' && campos.length === 0 && assentos.length === 0 && (
                  <p className="texto-aux">Alteração sem detalhe registrado.</p>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );

  if (semBotao) {
    return (
      <section className="space-y-2">
        <h3 className="secao-titulo">Histórico de alterações</h3>
        {lista}
      </section>
    );
  }

  return (
    <div className="space-y-2">
      <button type="button" onClick={abrir} aria-expanded={aberto} className="btn btn-sm btn-discreto">
        <History /> {aberto ? 'Ocultar histórico de alterações' : 'Ver histórico de alterações'}
      </button>
      {aberto && lista}
    </div>
  );
};
