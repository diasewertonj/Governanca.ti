/**
 * 09/12 · Permissões por empresa (antes "Acesso a outras empresas").
 * Uma linha por empresa ativa da conta, a principal primeiro. Lote 2: trocar o
 * perfil fica em rascunho até "Salvar permissões"; confirmação só quando amplia
 * o acesso (utils/papeis.ts), reduzir/tirar salva direto, com registro no banco.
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
import { useRegistrarPendencias } from '../../hooks/usePendencias.ts';
import { DESCRICAO_PAPEL, NIVEL_DONO, NIVEL_PAPEL, ROTULO_PAPEL, ampliaAcesso, papeisQueDou } from '../../utils/papeis.ts';

/** Do menor para o maior, como o dono pediu */
const ORDEM: UserRole[] = ['colaborador', 'rh', 'compras', 'ti_suporte', 'ti_admin'];
const SEM_ACESSO = '';

export const PermissoesPorEmpresa: React.FC<{ colaboradorId: string; nome: string; ehDono?: boolean }> = ({ colaboradorId, nome, ehDono }) => {
  const { recarregarEmpresas, employees, updateEmployeeRole, currentUser, currentRole, souAdminDaConta } = useApp();
  const [acessos, setAcessos] = useState<AcessoEmpresa[] | null>(null);
  const [empresasConta, setEmpresasConta] = useState<EmpresaDaConta[]>([]);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState<string | null>(null);
  // Rascunho por empresa: '' = sem acesso; nada grava até "Salvar permissões".
  // Carimbado com a pessoa: trocar de pessoa não leva o rascunho junto.
  const [rascunho, setRascunho] = useState<{ pessoa: string; valores: Record<string, string> }>({ pessoa: colaboradorId, valores: {} });
  const pendentes = rascunho.pessoa === colaboradorId ? rascunho.valores : {};
  const setPendentes = (fn: (p: Record<string, string>) => Record<string, string>) =>
    setRascunho((r) => ({ pessoa: colaboradorId, valores: fn(r.pessoa === colaboradorId ? r.valores : {}) }));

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

  useRegistrarPendencias(
    `permissoes-empresa:${colaboradorId}`,
    Object.keys(pendentes).length ? [`Permissões por empresa de ${nome} não salvas`] : []
  );

  // 22/12 (reteste): depois de "Criar acesso" (temLogin vira true) relê na hora, sem reabrir a ficha
  const temLogin = employees.find((e) => e.id === colaboradorId)?.temLogin;
  useEffect(() => {
    let vivo = true;
    void ler().then((r) => vivo && aplicar(r));
    return () => {
      vivo = false;
    };
  }, [ler, temLogin]);


  const meuNivel = souAdminDaConta ? NIVEL_DONO : NIVEL_PAPEL[currentRole] || 1;
  const souEu = colaboradorId === currentUser?.id;
  const pessoa = employees.find((e) => e.id === colaboradorId);
  const empresaAtual = empresasConta.find((e) => e.atual);
  const semLogin = acessos !== null && acessos.length === 0 && !erro;
  const origemId = acessos?.find((a) => a.propria)?.empresaId ?? empresaAtual?.id;
  const linhas = empresasConta
    .filter((e) => e.ativa)
    .sort((a, b) => Number(!!b.principal) - Number(!!a.principal) || a.nome.localeCompare(b.nome, 'pt-BR'));

  const papelGravado = (e: EmpresaDaConta): string => {
    const acesso = acessos?.find((a) => a.empresaId === e.id);
    if (e.id === origemId) {
      return e.id === empresaAtual?.id ? pessoa?.role || acesso?.papel || 'colaborador' : acesso?.papel || 'colaborador';
    }
    return acesso?.papel ?? SEM_ACESSO;
  };
  const alterar = (e: EmpresaDaConta, valor: string) =>
    setPendentes((p) => {
      const resto = { ...p };
      if (valor === papelGravado(e)) delete resto[e.id];
      else resto[e.id] = valor;
      return resto;
    });
  const rotuloValor = (v: string) => (v === SEM_ACESSO ? 'Sem acesso' : ROTULO_PAPEL[v as UserRole]);

  const salvar = async () => {
    const mudancas = linhas.filter((e) => e.id in pendentes);
    if (mudancas.length === 0) return;
    const ampliacoes = mudancas.filter((e) =>
      ampliaAcesso((papelGravado(e) || null) as UserRole | null, (pendentes[e.id] || null) as UserRole | null)
    );
    if (
      ampliacoes.length > 0 &&
      !(await confirmar({
        titulo: 'Ampliar acesso',
        mensagem:
          `Estas mudanças ampliam o acesso de ${nome}:\n` +
          ampliacoes
            .map((e) => `${e.nome}: ${rotuloValor(papelGravado(e))} → ${rotuloValor(pendentes[e.id])} (${DESCRICAO_PAPEL[pendentes[e.id] as UserRole]})`)
            .join('\n') +
          '\n\nFica registrado quem mudou.',
        confirmar: 'Salvar e ampliar',
        cancelar: 'Voltar',
      }))
    )
      return;
    // Uma a uma: se uma falhar, as já salvas saem do rascunho e o erro aparece
    for (const e of mudancas) {
      const valor = pendentes[e.id];
      setSalvando(e.id);
      setErro('');
      try {
        if (e.id === origemId) updateEmployeeRole(colaboradorId, valor as UserRole);
        else if (valor === SEM_ACESSO) await removerAcessoDb(colaboradorId, e.id);
        else await concederAcessoDb(colaboradorId, e.id, valor as UserRole);
        setPendentes((p) => {
          const resto = { ...p };
          delete resto[e.id];
          return resto;
        });
      } catch (err) {
        setErro(mensagemDeErro(err));
        break;
      } finally {
        setSalvando(null);
      }
    }
    const [r] = await Promise.all([ler(), recarregarEmpresas()]);
    aplicar(r);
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
                    value={pendentes[e.id] ?? papel}
                    onChange={(ev) => alterar(e, ev.target.value)}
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
                    value={pendentes[e.id] ?? acesso?.papel ?? SEM_ACESSO}
                    onChange={(ev) => alterar(e, ev.target.value)}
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
                <tr key={e.id} className={e.id in pendentes ? 'bg-amber-50' : ''}>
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
      {Object.keys(pendentes).length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="texto-aux">
            {Object.keys(pendentes).length} {Object.keys(pendentes).length === 1 ? 'mudança não salva' : 'mudanças não salvas'}
          </span>
          <span className="ml-auto flex gap-2">
            <button type="button" onClick={() => setPendentes(() => ({}))} disabled={!!salvando} className="btn btn-sm btn-secundario">
              Descartar
            </button>
            <button type="button" onClick={() => void salvar()} disabled={!!salvando} className="btn btn-sm btn-primario">
              {salvando ? 'Salvando…' : 'Salvar permissões'}
            </button>
          </span>
        </div>
      )}
      {erro && <p className="erro">{erro}</p>}
    </div>
  );
};
