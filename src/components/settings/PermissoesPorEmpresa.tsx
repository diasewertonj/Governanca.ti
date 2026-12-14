/**
 * 09/12 · Permissões por empresa (antes "Acesso a outras empresas").
 * Uma linha por empresa ativa da conta, a principal primeiro; trocar o perfil já salva.
 * Só aparece na empresa principal, para o responsável pela conta (o banco confere as duas coisas).
 * - Empresa de origem: muda o perfil do próprio cadastro (mesmo caminho da ficha e de Pessoas e acessos).
 * - Outras empresas: perfil → conceder_acesso; "Sem acesso" → remover_acesso (o histórico fica).
 */
import React, { useCallback, useEffect, useState } from 'react';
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
import { NIVEL_DONO, NIVEL_PAPEL, ROTULO_PAPEL, papeisQueDou } from '../../utils/papeis.ts';

/** Do menor para o maior, como o dono pediu */
const ORDEM: UserRole[] = ['colaborador', 'rh', 'compras', 'ti_suporte', 'ti_admin'];
const SEM_ACESSO = '';

export const PermissoesPorEmpresa: React.FC<{ colaboradorId: string; nome: string; ehDono?: boolean }> = ({ colaboradorId, nome, ehDono }) => {
  const { recarregarEmpresas, employees, updateEmployeeRole, currentUser, currentRole, souAdminDaConta } = useApp();
  const [acessos, setAcessos] = useState<AcessoEmpresa[] | null>(null);
  const [empresasConta, setEmpresasConta] = useState<EmpresaDaConta[]>([]);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState<string | null>(null);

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

  useEffect(() => {
    let vivo = true;
    void ler().then((r) => vivo && aplicar(r));
    return () => {
      vivo = false;
    };
  }, [ler]);

  const executar = async (empresaId: string, acao: () => Promise<void>) => {
    setSalvando(empresaId);
    setErro('');
    try {
      await acao();
      const [r] = await Promise.all([ler(), recarregarEmpresas()]);
      aplicar(r);
    } catch (err) {
      setErro(mensagemDeErro(err));
    } finally {
      setSalvando(null);
    }
  };

  const meuNivel = souAdminDaConta ? NIVEL_DONO : NIVEL_PAPEL[currentRole] || 1;
  const souEu = colaboradorId === currentUser?.id;
  const pessoa = employees.find((e) => e.id === colaboradorId);
  const empresaAtual = empresasConta.find((e) => e.atual);
  const semLogin = acessos !== null && acessos.length === 0 && !erro;
  const origemId = acessos?.find((a) => a.propria)?.empresaId ?? empresaAtual?.id;
  const linhas = empresasConta
    .filter((e) => e.ativa)
    .sort((a, b) => Number(!!b.principal) - Number(!!a.principal) || a.nome.localeCompare(b.nome, 'pt-BR'));

  // Perfil mais alto da empresa: sempre pede confirmação antes de salvar
  const confirmaAdmin = (empresaNome: string) =>
    confirmar({
      titulo: 'Administrador da T.I.',
      mensagem: `Dar a ${nome} o perfil Administrador da T.I. em ${empresaNome}? É o perfil mais alto da empresa.`,
      confirmar: 'Dar o perfil',
      cancelar: 'Voltar',
    });

  const mudarOrigem = async (valor: UserRole) => {
    if (valor === 'ti_admin' && !(await confirmaAdmin(empresaAtual?.nome || ''))) return;
    updateEmployeeRole(colaboradorId, valor);
  };

  const mudarOutra = async (e: EmpresaDaConta, valor: string) => {
    if (valor === 'ti_admin' && !(await confirmaAdmin(e.nome))) return;
    if (valor === SEM_ACESSO) {
      const ok = await confirmar({
        titulo: `Tirar o acesso de ${nome} a ${e.nome}`,
        mensagem: 'A pessoa deixa de entrar nesta empresa. O histórico dela lá (chamados e termos) fica.',
        confirmar: 'Tirar acesso',
        cancelar: 'Voltar',
        perigo: true,
      });
      if (ok) void executar(e.id, () => removerAcessoDb(colaboradorId, e.id));
      return;
    }
    void executar(e.id, () => concederAcessoDb(colaboradorId, e.id, valor as UserRole));
  };

  const opcoes = (atual: UserRole | undefined) => {
    const posso = new Set(papeisQueDou(meuNivel, atual));
    return ORDEM.map((p) => (
      <option key={p} value={p} disabled={!posso.has(p)}>
        {ROTULO_PAPEL[p]}
      </option>
    ));
  };

  if (acessos === null) return <p className="texto-aux">Carregando…</p>;

  return (
    <div className="space-y-3">
      {semLogin && <p className="texto-aux">Crie o acesso primeiro.</p>}
      <div className="cartao-tabela">
        <table className="tabela">
          <thead>
            <tr>
              <th>Empresa</th>
              <th>Permissão</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((e) => {
              const acesso = acessos.find((a) => a.empresaId === e.id);
              const ehOrigem = e.id === origemId;
              const rotuloSelect = `Permissão de ${nome} em ${e.nome}`;
              let campo: React.ReactNode;
              if (ehOrigem) {
                // Origem: o perfil do próprio cadastro (só dá para mudar o da empresa atual)
                const papel: UserRole = e.id === empresaAtual?.id ? pessoa?.role || acesso?.papel || 'colaborador' : acesso?.papel || 'colaborador';
                const editavel = e.id === empresaAtual?.id && !ehDono && !souEu && NIVEL_PAPEL[papel] < meuNivel;
                campo = editavel ? (
                  <select
                    value={papel}
                    onChange={(ev) => void mudarOrigem(ev.target.value as UserRole)}
                    disabled={!!salvando}
                    aria-label={rotuloSelect}
                    className="campo campo-sm w-auto"
                  >
                    {opcoes(papel)}
                  </select>
                ) : (
                  <span className="inline-flex flex-wrap items-center gap-2 text-slate-800">
                    {ROTULO_PAPEL[papel]}
                    {ehDono && <span className="selo selo-info">Dono</span>}
                  </span>
                );
              } else {
                const travada = semLogin || (!!ehDono && !souEu);
                campo = (
                  <select
                    value={acesso?.papel ?? SEM_ACESSO}
                    onChange={(ev) => void mudarOutra(e, ev.target.value)}
                    disabled={travada || !!salvando}
                    aria-label={rotuloSelect}
                    className="campo campo-sm w-auto"
                  >
                    <option value={SEM_ACESSO}>Sem acesso</option>
                    {opcoes(acesso?.papel)}
                  </select>
                );
              }
              return (
                <tr key={e.id}>
                  <td>
                    <span className="inline-flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">{e.nome}</span>
                      {e.principal && <span className="selo selo-info">Principal</span>}
                      {ehOrigem && <span className="selo selo-neutro">Origem</span>}
                    </span>
                  </td>
                  <td>
                    {campo}
                    {salvando === e.id && <span className="texto-aux ml-2">Salvando…</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {erro && <p className="erro">{erro}</p>}
    </div>
  );
};
