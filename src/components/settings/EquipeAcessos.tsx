/**
 * 13.3 · Administração › Pessoas e acessos › Responsáveis pela conta (só o responsável pela conta).
 * A equipe técnica da empresa atual e as empresas da conta em que cada um atua.
 * Clicar na pessoa abre a ficha dela: dados, login, senha e "Acesso a outras empresas".
 * Aqui só se inclui ou tira o responsável pela conta.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, ShieldOff, Users } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { Carregando, Vazio } from '../ui/Tela.tsx';
import { confirmar } from '../ui/dialogo.tsx';
import { mensagemDeErro } from '../../services/supabaseDb.ts';
import { definirAdminContaDb, equipeDaConta } from '../../services/empresasDb.ts';
import { pessoasDaEquipe, type AcessosDaPessoaNaConta } from '../../utils/equipe.ts';
import { RESPONSAVEL_CONTA, ROTULO_PAPEL } from '../../utils/papeis.ts';
import type { Employee } from '../../types/index.ts';

export const EquipeAcessos: React.FC = () => {
  const { employees, currentUser, abrirFicha, pilhaFichas } = useApp();
  const [equipe, setEquipe] = useState<Map<string, AcessosDaPessoaNaConta> | null>(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState<string | null>(null);
  const fichaAberta = pilhaFichas.length > 0;

  const ler = useCallback(
    () =>
      equipeDaConta().then(
        (m) => ({ m, erro: '' }),
        (err: unknown) => ({
          m: new Map<string, AcessosDaPessoaNaConta>(),
          erro: mensagemDeErro(err),
        })
      ),
    []
  );

  // Carrega ao abrir e de novo quando a ficha da pessoa fecha (os acessos podem ter mudado lá)
  useEffect(() => {
    if (fichaAberta) return;
    let vivo = true;
    void ler().then((r) => {
      if (!vivo) return;
      setEquipe(r.m);
      setErro(r.erro);
    });
    return () => {
      vivo = false;
    };
  }, [ler, fichaAberta]);

  const mudarAdmin = async (e: Employee, admin: boolean) => {
    const ok = await confirmar(
      admin
        ? {
            titulo: `Tornar ${e.nome} ${RESPONSAVEL_CONTA.toLowerCase()}`,
            mensagem: 'A pessoa passa a ver as empresas da conta em Pessoas e acessos: cria e edita empresas, dá acesso a outras pessoas e muda os responsáveis.',
            confirmar: 'Tornar responsável',
            cancelar: 'Voltar',
          }
        : {
            titulo: `Tirar ${e.nome} dos responsáveis pela conta`,
            mensagem: 'A pessoa continua com os acessos às empresas, mas deixa de ver as empresas da conta e a equipe.',
            confirmar: 'Tirar responsável',
            cancelar: 'Voltar',
            perigo: true,
          }
    );
    if (!ok) return;
    setOcupado(e.id);
    setErro('');
    try {
      await definirAdminContaDb(e.id, admin);
      const r = await ler();
      setEquipe(r.m);
      setErro(r.erro);
    } catch (err) {
      setErro(mensagemDeErro(err));
    } finally {
      setOcupado(null);
    }
  };

  if (!equipe) return <Carregando linhas={3} />;
  const pessoas = pessoasDaEquipe(employees, equipe);

  return (
    <div className="space-y-3">
      {erro && <p className="erro">{erro}</p>}
      {pessoas.length === 0 ? (
        <Vazio titulo="Nenhum técnico cadastrado" icone={<Users className="ico-lg" />}>
          Cadastre a pessoa em Pessoas › Colaboradores e escolha o perfil de acesso {ROTULO_PAPEL.ti_suporte} ou {ROTULO_PAPEL.ti_admin} em Acesso e perfis.
        </Vazio>
      ) : (
        <div className="cartao-tabela">
          <table className="tabela tabela-cartoes">
            <thead>
              <tr>
                <th>Pessoa</th>
                <th>Empresas em que atua</th>
                <th className="num">{RESPONSAVEL_CONTA}</th>
              </tr>
            </thead>
            <tbody>
              {pessoas.map((e) => {
                const p = equipe.get(e.id);
                const souEu = currentUser?.id === e.id;
                return (
                  <tr key={e.id} className="cursor-pointer" onClick={() => abrirFicha({ tipo: 'colaborador', id: e.id })}>
                    <td data-label="Pessoa">
                      <span className="block truncate font-semibold text-slate-900">{e.nome}</span>
                      <span className="texto-aux block truncate">{e.cargo || e.email}</span>
                    </td>
                    <td data-label="Empresas em que atua">
                      {p?.acessos.length ? (
                        <span className="flex flex-wrap gap-1">
                          {p.acessos.map((a) => (
                            <span key={a.empresaId} className={`selo ${a.propria ? 'selo-info' : 'selo-neutro'}`}>
                              {a.empresaNome} · {ROTULO_PAPEL[a.papel] || a.papel}
                            </span>
                          ))}
                        </span>
                      ) : (
                        <span className="texto-aux">Sem login: use Criar acesso em Acesso e perfis</span>
                      )}
                    </td>
                    <td data-label={RESPONSAVEL_CONTA} className="num whitespace-nowrap" onClick={(ev) => ev.stopPropagation()}>
                      {p?.adminConta ? (
                        <span className="inline-flex flex-wrap items-center justify-end gap-1">
                          <span className="selo selo-ok">{RESPONSAVEL_CONTA}</span>
                          {!souEu && (
                            <button
                              type="button"
                              onClick={() => void mudarAdmin(e, false)}
                              disabled={!!ocupado}
                              className="btn btn-sm btn-discreto"
                              title={`Tirar ${e.nome} dos responsáveis pela conta`}
                            >
                              <ShieldOff />
                              <span className="sr-only">Tirar responsável</span>
                            </button>
                          )}
                        </span>
                      ) : p && e.role === 'ti_admin' ? (
                        <button type="button" onClick={() => void mudarAdmin(e, true)} disabled={!!ocupado} className="btn btn-sm btn-secundario">
                          <ShieldCheck />
                          Tornar responsável
                        </button>
                      ) : (
                        <span className="texto-aux">{p ? `Só quem tem perfil ${ROTULO_PAPEL.ti_admin} pode ser responsável pela conta` : 'Precisa de login'}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
