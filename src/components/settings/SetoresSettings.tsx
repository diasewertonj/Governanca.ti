/**
 * Seção 64 · Empresa e configurações › Setores (antes aba de Pessoas e acessos).
 * Novo setor grava na hora; ativar/inativar fica em rascunho até "Salvar situação dos setores".
 * Excluir só sem pessoas vinculadas (o contexto confere).
 */
import React, { useState } from 'react';
import { MapPin, Network, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { useRegistrarPendencias } from '../../hooks/usePendencias.ts';
import { confirmar } from '../ui/dialogo.tsx';
import { Numero } from '../gestao/pecas.tsx';
import { COR_ASSUNTO, TituloSecao } from '../ui/CartaoInfo.tsx';
import { pessoaDaBase } from '../../utils/pessoas.ts';
import { validarNovoSetor } from '../../utils/setores.ts';

export const SetoresSettings: React.FC = () => {
  const { departments, employees, cadastrarSetor, updateDepartment, deleteDepartment, currentRole } = useApp();
  const podeEditar = currentRole === 'ti_admin';
  const [novo, setNovo] = useState({ nome: '', codigo: '', descricao: '' });
  const [pendentes, setPendentes] = useState<Record<string, boolean>>({});
  const [gravando, setGravando] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; erro?: boolean } | null>(null);

  const itensPendentes = Object.entries(pendentes).flatMap(([id, ativo]) => {
    const dep = departments.find((d) => d.id === id);
    return dep ? [`Setor ${dep.nome}: ${ativo ? 'reativar' : 'inativar'}`] : [];
  });
  useRegistrarPendencias('setores', itensPendentes);

  const avisar = (texto: string, erro = false) => {
    setAviso({ texto, erro });
    if (!erro) setTimeout(() => setAviso(null), 3000);
  };

  // Lote 2: mesma validação do "Novo setor" no formulário do colaborador
  // (código é a identidade; homônimo não duplica) e grava esperando o banco.
  const adicionar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (gravando) return;
    const v = validarNovoSetor(departments, novo.nome, novo.codigo);
    if (!v.ok) return avisar(v.erro, true);
    setGravando(true);
    const { item, erro } = await cadastrarSetor({ nome: v.nome, codigo: v.codigo, descricao: novo.descricao.trim(), ativo: true });
    setGravando(false);
    if (!item) return avisar(erro || 'Não foi possível cadastrar o setor.', true);
    setNovo({ nome: '', codigo: '', descricao: '' });
    avisar('Setor cadastrado.');
  };

  const excluir = async (depId: string) => {
    const dep = departments.find((d) => d.id === depId);
    const vinculados = employees.filter((e) => e.setorId === depId).length;
    if (vinculados === 0 && !(await confirmar(`Excluir o setor "${dep?.nome}"?\n\nO setor sai das listas. Não dá para desfazer: para só tirar das listas, inative em vez de excluir.`))) return;
    setPendentes((p) => {
      const resto = { ...p };
      delete resto[depId];
      return resto;
    });
    const r = deleteDepartment(depId);
    if (!r.success) avisar(r.message || 'Não foi possível excluir o setor.', true);
    else avisar('Setor excluído.');
  };

  const alternar = (depId: string, ativoExibido: boolean) => {
    const original = departments.find((d) => d.id === depId)?.ativo;
    setPendentes((p) => {
      const resto = { ...p };
      if (!ativoExibido === original) delete resto[depId];
      else resto[depId] = !ativoExibido;
      return resto;
    });
  };

  const salvar = async () => {
    const gravou = await Promise.all(Object.entries(pendentes).map(([id, ativo]) => updateDepartment(id, { ativo })));
    setPendentes({});
    if (gravou.every(Boolean)) avisar('Situação dos setores salva.');
    else avisar('Nem todos os setores foram salvos. Confira a lista e tente de novo.', true);
  };

  // Lote 1: contadores na base oficial (desligada é histórico e não entra na soma dos setores)
  const semSetor = employees.filter((e) => pessoaDaBase(e) && !e.setorId).length;

  return (
    <div className="space-y-4">
      <div>
        <TituloSecao icone={Network} cor={COR_ASSUNTO.local}>
          Setores
        </TituloSecao>
        <p className="ajuda mt-1">Setores usados no cadastro de pessoas, nos custos por setor e nos relatórios</p>
      </div>

      {aviso && (
        <p role={aviso.erro ? 'alert' : 'status'} className={aviso.erro ? 'erro' : 'rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-800'}>
          {aviso.texto}
        </p>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Numero rotulo="Setores ativos" valor={String(departments.filter((d) => d.ativo).length)} detalhe="Aparecem no cadastro de pessoas" icone={MapPin} />
        <Numero rotulo="Setores inativos" valor={String(departments.filter((d) => !d.ativo).length)} detalhe="Fora das listas; histórico mantido" icone={MapPin} />
        <Numero rotulo="Pessoas sem setor" valor={String(semSetor)} detalhe="Ativas, sem setor no cadastro" tom={semSetor > 0 ? 'atencao' : undefined} />
      </div>

      {podeEditar && (
        <form onSubmit={(e) => void adicionar(e)} className="cartao p-4">
          <h3 className="secao-titulo mb-3">Novo setor</h3>
          <div className="grid grid-cols-1 items-end gap-4 md:grid-cols-[2fr_7rem_2fr_auto]">
            <div>
              <label htmlFor="setor-nome" className="rotulo">Nome do setor *</label>
              <input id="setor-nome" required value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} placeholder="Ex: Operações e logística" className="campo" />
            </div>
            <div>
              <label htmlFor="setor-codigo" className="rotulo">Sigla *</label>
              <input id="setor-codigo" required maxLength={5} value={novo.codigo} onChange={(e) => setNovo({ ...novo, codigo: e.target.value })} placeholder="Ex: OPR" className="campo font-mono" />
            </div>
            <div>
              <label htmlFor="setor-desc" className="rotulo">Finalidade</label>
              <input id="setor-desc" value={novo.descricao} onChange={(e) => setNovo({ ...novo, descricao: e.target.value })} placeholder="Ex: Centro de distribuição e fretes" className="campo" />
            </div>
            <button type="submit" disabled={gravando} className="btn btn-primario">
              <Plus />
              {gravando ? 'Adicionando…' : 'Adicionar setor'}
            </button>
          </div>
        </form>
      )}

      <div className="cartao-tabela">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 p-4">
          <div>
            <h3 className="secao-titulo">Setores cadastrados ({departments.length})</h3>
            <p className="ajuda">Setor com pessoas vinculadas não pode ser excluído, só inativado</p>
          </div>
          {itensPendentes.length > 0 && (
            <span className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setPendentes({})} className="btn btn-sm btn-secundario">
                Cancelar
              </button>
              <button type="button" onClick={salvar} className="btn btn-sm btn-primario">
                Salvar situação dos setores
              </button>
            </span>
          )}
        </div>
        <table className="tabela tabela-cartoes">
          <thead>
            <tr>
              <th>Sigla</th>
              <th>Setor</th>
              <th>Finalidade</th>
              <th className="num">Pessoas</th>
              <th>Situação</th>
              {podeEditar && <th className="col-acoes">Ações</th>}
            </tr>
          </thead>
          <tbody>
            {departments.map((dep) => {
              // Número exibido: base oficial. Excluir olha todos os vínculos, inclusive histórico.
              const vinculados = employees.filter((e) => e.setorId === dep.id && pessoaDaBase(e)).length;
              const vinculosTotais = employees.filter((e) => e.setorId === dep.id).length;
              const ativoExibido = pendentes[dep.id] ?? dep.ativo;
              return (
                <tr key={dep.id}>
                  <td data-label="Sigla" className="font-mono font-semibold text-slate-900">{dep.codigo}</td>
                  <td data-label="Setor" className="font-semibold text-slate-900">{dep.nome}</td>
                  <td data-label="Finalidade" className="text-slate-500">{dep.descricao || 'Sem descrição'}</td>
                  <td data-label="Pessoas" className="num">{vinculados}</td>
                  <td data-label="Situação">
                    <button
                      type="button"
                      onClick={() => alternar(dep.id, ativoExibido)}
                      disabled={!podeEditar}
                      title="Ativar ou inativar (salve em Salvar situação dos setores)"
                      className={`selo cursor-pointer ${ativoExibido ? 'selo-ok' : 'selo-neutro'} ${dep.id in pendentes ? 'ring-2 ring-amber-400' : ''}`}
                    >
                      {ativoExibido ? 'Ativo' : 'Inativo'}
                      {dep.id in pendentes && ' (não salvo)'}
                    </button>
                  </td>
                  {podeEditar && (
                    <td data-label="Ações" className="col-acoes">
                      <span className="acoes-linha">
                        <button
                          type="button"
                          onClick={() => void excluir(dep.id)}
                          title={vinculosTotais > 0 ? 'Tem pessoas vinculadas: inative em vez de excluir' : 'Excluir setor'}
                          aria-label={`Excluir setor ${dep.nome}`}
                          className={`btn-icone btn-icone-perigo ${vinculosTotais > 0 ? 'opacity-40' : ''}`}
                        >
                          <Trash2 />
                        </button>
                      </span>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
