import React, { useState } from 'react';
import { useApp } from '../../context/AppContext.tsx';
import { Download, Upload, UserPlus, Laptop, User } from 'lucide-react';
import { NewEmployeeModal } from './NewEmployeeModal.tsx';
import { ImportarCadastros } from '../importacao/ImportarCadastros.tsx';
import { Busca, CabecalhoTela, Vazio } from '../ui/Tela.tsx';
import { ehColaboradorDaEmpresa } from '../../types/index.ts';
import { ROTULO_PAPEL } from '../../utils/papeis.ts';
import { pessoaDaBase, totalPessoasDaBase } from '../../utils/pessoas.ts';
import { baixarCsv, paraCsv } from '../../utils/financeiro.ts';
import { plural } from '../../utils/formatters.ts';

/** Seção 50: duas iniciais (primeiro e último nome), como foto da pessoa nas listas */
const iniciais = (nome: string) => {
  const p = nome.trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] || '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
};

const SELO_STATUS: Record<string, string> = { ativo: 'selo-ok', ferias: 'selo-atencao', desligado: 'selo-neutro' };
const ROTULO_STATUS: Record<string, string> = { ativo: 'Ativo', ferias: 'Férias', desligado: 'Desligado' };

// 08/12: só funcionários da empresa selecionada. Prestadores, externos e a equipe do sistema ficam em
// Administração › Pessoas e acessos; o perfil de acesso de cada pessoa muda na ficha.

export const CollaboratorsView: React.FC<{ abaInicial?: string }> = ({ abaInicial }) => {
  const { employees, departments, assets, licenses, setSelectedEmployeeIdFor360 } = useApp();

  const [searchTerm, setSearchTerm] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('todos');
  // Lote 1: a lista abre na base oficial (ativas, com férias); desligada é histórico, no filtro
  const [statusFilter, setStatusFilter] = useState('ativas');
  const [showNewEmployeeModal, setShowNewEmployeeModal] = useState(false);
  // Lote 2: onboarding (boas-vindas e cartão do Início) abre direto no importador
  const [importando, setImportando] = useState(abaInicial === 'importar');

  const totalBase = totalPessoasDaBase(employees);
  const filteredEmployees = employees.filter((emp) => {
    // Fora da lista: usuário externo e perfil pela conta (EXT-), como na base oficial
    if (!ehColaboradorDaEmpresa(emp) || (emp.matricula || '').startsWith('EXT-')) return false;
    const matchesDept = departmentFilter === 'todos' || emp.setorId === departmentFilter;
    const matchesStatus =
      statusFilter === 'todos' || (statusFilter === 'ativas' ? pessoaDaBase(emp) : emp.status === statusFilter);
    const matchesSearch =
      emp.nome.toLowerCase().includes(searchTerm.toLowerCase()) ||
      emp.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
      emp.matricula.toLowerCase().includes(searchTerm.toLowerCase()) ||
      emp.cargo.toLowerCase().includes(searchTerm.toLowerCase());

    return matchesDept && matchesStatus && matchesSearch;
  });

  const getDepartment = (depId?: string) => departments.find((d) => d.id === depId);
  const getManager = (gestorId?: string) => employees.find((e) => e.id === gestorId);
  const getCustodyCount = (empId: string) => assets.filter((a) => a.custodianteId === empId).length;
  const getLicensesCount = (empId: string) => licenses.filter((l) => l.colaboradoresIds.includes(empId)).length;

  // Lote 1 (decisão 11): exporta a lista como está filtrada na tela
  const exportar = () =>
    baixarCsv(
      'colaboradores.csv',
      paraCsv(
        ['Nome', 'Matrícula', 'Cargo', 'E-mail', 'Setor', 'Gestor', 'Situação', 'Equipamentos em uso', 'Licenças'],
        filteredEmployees.map((emp) => [
          emp.nome,
          emp.matricula,
          emp.cargo,
          emp.email,
          getDepartment(emp.setorId)?.nome || 'Sem setor',
          getManager(emp.gestorId)?.nome || '',
          ROTULO_STATUS[emp.status] || emp.status,
          getCustodyCount(emp.id),
          getLicensesCount(emp.id),
        ])
      )
    );

  return (
    <div className="space-y-4">
      <CabecalhoTela
        titulo="Colaboradores"
        subtitulo={`Pessoas, setores, equipamentos e licenças em uso · ${totalBase} ${totalBase === 1 ? 'pessoa ativa' : 'pessoas ativas'}. Clique na pessoa para abrir a ficha.`}
        acoes={
          <>
            <button type="button" onClick={exportar} className="btn btn-secundario">
              <Download /> Exportar CSV
            </button>
            <button type="button" onClick={() => setImportando(true)} className="btn btn-secundario">
              <Upload /> Importar planilha
            </button>
            <button type="button" onClick={() => setShowNewEmployeeModal(true)} className="btn btn-primario">
              <UserPlus /> Novo colaborador
            </button>
          </>
        }
        filtros={
          <>
            <Busca id="colaboradores-busca" valor={searchTerm} onMudar={setSearchTerm} placeholder="Buscar por nome, matrícula, cargo ou e-mail..." />
            <select value={departmentFilter} onChange={(e) => setDepartmentFilter(e.target.value)} aria-label="Filtrar por setor" className="campo campo-sm">
              <option value="todos">Todos os setores</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nome}
                </option>
              ))}
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filtrar por situação" className="campo campo-sm">
              <option value="ativas">Ativas (base)</option>
              <option value="todos">Todas as situações</option>
              <option value="ativo">Ativo</option>
              <option value="ferias">Férias</option>
              <option value="desligado">Desligado</option>
            </select>
          </>
        }
      />

      <div className="cartao-tabela">
        <table className="tabela tabela-cartoes">
          <thead>
            <tr>
              <th>Colaborador</th>
              <th className="hidden xl:table-cell">Matrícula</th>
              <th>Setor</th>
              <th className="hidden 2xl:table-cell">Gestor</th>
              <th className="hidden xl:table-cell">Equipamentos em uso</th>
              <th>Situação</th>
              <th className="col-acoes">Ações</th>
            </tr>
          </thead>
          <tbody>
            {filteredEmployees.length > 0 ? (
              filteredEmployees.map((emp) => {
                const dept = getDepartment(emp.setorId);
                const manager = getManager(emp.gestorId);
                const custodyCount = getCustodyCount(emp.id);
                const licCount = getLicensesCount(emp.id);

                return (
                  <tr key={emp.id} onClick={() => setSelectedEmployeeIdFor360(emp.id)} className="hover:bg-slate-50/70 cursor-pointer">
                    <td data-label="Colaborador">
                      <div className="flex items-center gap-3">
                        <div className="w-7 h-7 shrink-0 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold flex items-center justify-center" aria-hidden="true">
                          {iniciais(emp.nome)}
                        </div>
                        <div>
                          <span className="font-semibold text-slate-900 block">{emp.nome}</span>
                          <span className="text-slate-500">{emp.cargo}</span>
                          {emp.role && emp.role !== 'colaborador' && (
                            <span className="mt-1 flex flex-wrap gap-1">
                              <span className="selo selo-info">{ROTULO_PAPEL[emp.role]}</span>
                            </span>
                          )}
                        </div>
                      </div>
                    </td>

                    <td data-label="Matrícula" className="hidden xl:table-cell font-mono text-slate-600">
                      {emp.matricula}
                    </td>

                    <td data-label="Setor" className="text-slate-800">
                      {dept?.nome || (ehColaboradorDaEmpresa(emp) ? 'Sem setor' : 'Externo')}
                    </td>

                    <td data-label="Gestor" className="hidden 2xl:table-cell">
                      {manager ? (
                        <span className="text-slate-800 flex items-center gap-1">
                          <User className="ico-sm text-slate-500" />
                          {manager.nome}
                        </span>
                      ) : (
                        <span className="text-slate-500 italic">Diretoria</span>
                      )}
                    </td>

                    <td data-label="Equipamentos em uso" className="hidden xl:table-cell">
                      <div className="flex items-center gap-2">
                        {custodyCount > 0 ? (
                          <>
                            <Laptop className="ico-sm text-slate-400" aria-hidden="true" />
                            <span className="font-semibold text-slate-900">{plural(custodyCount, 'item', 'itens')}</span>
                          </>
                        ) : (
                          <span className="text-slate-500">Nenhum</span>
                        )}
                        {licCount > 0 && <span className="selo selo-neutro">+{plural(licCount, 'licença')}</span>}
                      </div>
                    </td>

                    <td data-label="Situação">
                      <span className={`selo ${SELO_STATUS[emp.status] || 'selo-neutro'}`}>{ROTULO_STATUS[emp.status] || emp.status}</span>
                    </td>

                    <td data-label="Ações" className="col-acoes">
                      <span className="acoes-linha">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedEmployeeIdFor360(emp.id);
                          }}
                          aria-label={`Abrir a ficha de ${emp.nome}`}
                          className="btn btn-sm btn-secundario"
                        >
                          Ficha
                        </button>
                      </span>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={7}>
                  <Vazio
                    titulo="Nenhum colaborador encontrado"
                    acao={
                      <button type="button" onClick={() => { setSearchTerm('');setDepartmentFilter('todos'); setStatusFilter('ativas'); }} className="btn btn-sm btn-secundario">
                        Limpar filtros
                      </button>
                    }
                  >
                    Nenhuma pessoa com os filtros aplicados.
                  </Vazio>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {showNewEmployeeModal && <NewEmployeeModal onClose={() => setShowNewEmployeeModal(false)} />}
      {importando && <ImportarCadastros tipo="pessoas" onFechar={() => setImportando(false)} />}
    </div>
  );
};
