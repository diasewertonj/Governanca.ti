/**
 * 13.2 · Acesso a outras empresas da conta (ficha da pessoa e Configurações › Usuários).
 * Só o administrador da conta vê. Dar acesso cria, na outra empresa, um cadastro da pessoa
 * com o papel escolhido (o login continua o mesmo); remover tira o vínculo e guarda o histórico.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { confirmar } from '../ui/dialogo.tsx';
import { mensagemDeErro } from '../../services/supabaseDb.ts';
import {
  acessosDaPessoa,
  concederAcessoDb,
  listarEmpresasConta,
  removerAcessoDb,
  type AcessoEmpresa,
  type EmpresaDaConta,
} from '../../services/empresasDb.ts';
import type { UserRole } from '../../types/index.ts';

export const ROTULO_PAPEL_EMPRESA: Record<UserRole, string> = {
  ti_admin: 'Administrador de T.I.',
  ti_suporte: 'Suporte de T.I.',
  rh: 'Recursos Humanos (RH)',
  compras: 'Compras',
  colaborador: 'Colaborador',
};
const PAPEIS = Object.keys(ROTULO_PAPEL_EMPRESA) as UserRole[];

export const AcessoOutrasEmpresas: React.FC<{ colaboradorId: string; nome: string; semTitulo?: boolean }> = ({ colaboradorId, nome, semTitulo }) => {
  const { recarregarEmpresas } = useApp();
  const [acessos, setAcessos] = useState<AcessoEmpresa[] | null>(null);
  const [empresasConta, setEmpresasConta] = useState<EmpresaDaConta[]>([]);
  const [erro, setErro] = useState('');
  const [empresaNova, setEmpresaNova] = useState('');
  const [papelNovo, setPapelNovo] = useState<UserRole>('ti_suporte');
  const [salvando, setSalvando] = useState(false);

  const ler = useCallback(
    () =>
      Promise.all([acessosDaPessoa(colaboradorId), listarEmpresasConta()]).then(
        ([a, e]) => ({ a, e, erro: '' }),
        (err: unknown) => ({ a: [] as AcessoEmpresa[], e: [] as EmpresaDaConta[], erro: mensagemDeErro(err) })
      ),
    [colaboradorId]
  );
  const aplicar = (r: { a: AcessoEmpresa[]; e: EmpresaDaConta[]; erro: string }) => {
    setAcessos(r.a);
    setEmpresasConta(r.e);
    setErro(r.erro);
  };
  const carregar = async () => aplicar(await ler());

  useEffect(() => {
    let vivo = true;
    void ler().then((r) => vivo && aplicar(r));
    return () => {
      vivo = false;
    };
  }, [ler]);

  const executar = async (acao: () => Promise<void>) => {
    setSalvando(true);
    setErro('');
    try {
      await acao();
      await Promise.all([carregar(), recarregarEmpresas()]);
      return true;
    } catch (err) {
      setErro(mensagemDeErro(err));
      return false;
    } finally {
      setSalvando(false);
    }
  };

  const dar = async () => {
    if (!empresaNova) return;
    if (await executar(() => concederAcessoDb(colaboradorId, empresaNova, papelNovo))) setEmpresaNova('');
  };
  const mudarPapel = (a: AcessoEmpresa, papel: UserRole) => void executar(() => concederAcessoDb(colaboradorId, a.empresaId, papel));
  const remover = async (a: AcessoEmpresa) => {
    const ok = await confirmar({
      titulo: `Remover o acesso de ${nome} a ${a.empresaNome}`,
      mensagem: 'A pessoa deixa de entrar nesta empresa. O cadastro dela lá continua, com o histórico de chamados e termos.',
      confirmar: 'Remover acesso',
      cancelar: 'Voltar',
      perigo: true,
    });
    if (ok) void executar(() => removerAcessoDb(colaboradorId, a.empresaId));
  };

  const comAcesso = new Set((acessos || []).map((a) => a.empresaId));
  const disponiveis = empresasConta.filter((e) => e.ativa && !comAcesso.has(e.id));
  const semLogin = acessos !== null && acessos.length === 0 && !erro;

  return (
    <div className="space-y-3">
      {!semTitulo && (
        <h3 className="secao-titulo flex items-center gap-2">
          <Building2 className="ico text-blue-600" aria-hidden="true" />
          Acesso a outras empresas
        </h3>
      )}
      {acessos === null ? (
        <p className="texto-aux">Carregando…</p>
      ) : semLogin ? (
        <p className="texto-aux">Esta pessoa ainda não tem login. Crie o acesso dela ao Nexus primeiro.</p>
      ) : (
        <>
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {acessos.map((a) => (
              <li key={a.empresaId} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-slate-900">{a.empresaNome}</span>
                  {a.propria && <span className="texto-aux">Empresa do cadastro da pessoa</span>}
                </span>
                {a.propria ? (
                  <span className="selo selo-neutro">{ROTULO_PAPEL_EMPRESA[a.papel] || a.papel}</span>
                ) : (
                  <>
                    <select
                      value={a.papel}
                      onChange={(e) => mudarPapel(a, e.target.value as UserRole)}
                      disabled={salvando}
                      aria-label={`Papel de ${nome} em ${a.empresaNome}`}
                      className="campo campo-sm w-auto"
                    >
                      {PAPEIS.map((p) => (
                        <option key={p} value={p}>
                          {ROTULO_PAPEL_EMPRESA[p]}
                        </option>
                      ))}
                    </select>
                    <button type="button" onClick={() => void remover(a)} disabled={salvando} className="btn btn-sm btn-discreto" title="Remover acesso">
                      <Trash2 />
                      <span className="sr-only sm:not-sr-only">Remover</span>
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
          {disponiveis.length > 0 ? (
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-[12rem] flex-1">
                <label htmlFor={`acesso-empresa-${colaboradorId}`} className="rotulo">
                  Empresa
                </label>
                <select id={`acesso-empresa-${colaboradorId}`} value={empresaNova} onChange={(e) => setEmpresaNova(e.target.value)} className="campo campo-sm">
                  <option value="">Escolha a empresa</option>
                  {disponiveis.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.nome}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor={`acesso-papel-${colaboradorId}`} className="rotulo">
                  Papel nessa empresa
                </label>
                <select id={`acesso-papel-${colaboradorId}`} value={papelNovo} onChange={(e) => setPapelNovo(e.target.value as UserRole)} className="campo campo-sm">
                  {PAPEIS.map((p) => (
                    <option key={p} value={p}>
                      {ROTULO_PAPEL_EMPRESA[p]}
                    </option>
                  ))}
                </select>
              </div>
              <button type="button" onClick={() => void dar()} disabled={!empresaNova || salvando} className="btn btn-sm btn-primario">
                <Plus />
                {salvando ? 'Salvando…' : 'Dar acesso'}
              </button>
            </div>
          ) : (
            <p className="ajuda">
              {empresasConta.length > 1
                ? 'A pessoa já tem acesso a todas as empresas ativas da conta.'
                : 'A conta tem uma empresa só. Cadastre outras em Administração › Empresas.'}
            </p>
          )}
        </>
      )}
      {erro && <p className="erro">{erro}</p>}
    </div>
  );
};
