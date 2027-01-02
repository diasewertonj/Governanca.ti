/**
 * Correção 13.4b · "Escolher quem assume" uma empresa do cliente (painel da plataforma).
 * Alguém da conta (desta empresa ou com login em outra) ou uma pessoa nova. Num passo só:
 * papel de Administrador da T.I. na empresa, login (se ainda não tiver) e responsável pela
 * conta (se a conta ficaria sem). A senha provisória aparece uma vez.
 */
import React, { useEffect, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { Janela } from '../ui/Janela.tsx';
import { mensagemDeErro } from '../../services/supabaseDb.ts';
import { assumirEmpresa, candidatosEmpresa, criarLoginAdmin, definirAdminContaPlataforma, type Candidato, type EmpresaDaFicha } from '../../services/plataformaDb.ts';

/** 08/12: com `assinante`, escolhe o assinante da conta (na principal) e tira os anteriores */
export const EscolherQuemAssume: React.FC<{
  empresa: EmpresaDaFicha;
  assinante?: { substituir: string[] };
  onFechar: () => void;
  onFeito: (r: { nome: string; email?: string; senha?: string; aviso?: string }) => void;
}> = ({ empresa, assinante, onFechar, onFeito }) => {
  const [candidatos, setCandidatos] = useState<Candidato[] | null>(null);
  const [modo, setModo] = useState<'conta' | 'nova'>('conta');
  const [escolhido, setEscolhido] = useState('');
  const [nova, setNova] = useState({ nome: '', email: '' });
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let vivo = true;
    candidatosEmpresa(empresa.id).then(
      (l) => {
        if (!vivo) return;
        setCandidatos(l);
        if (!l.length) setModo('nova');
      },
      (err: unknown) => vivo && setErro(mensagemDeErro(err))
    );
    return () => {
      vivo = false;
    };
  }, [empresa.id]);

  const desta = (candidatos || []).filter((c) => c.desta_empresa);
  const outras = (candidatos || []).filter((c) => !c.desta_empresa);

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (modo === 'conta' && !escolhido) return setErro('Escolha a pessoa.');
    if (modo === 'nova' && (!nova.nome.trim() || !nova.email.trim())) return setErro('Informe nome e e-mail da pessoa nova.');
    setSalvando(true);
    setErro('');
    try {
      const r = await assumirEmpresa(empresa.id, modo === 'conta' ? { colaboradorId: escolhido } : nova);
      const nome = modo === 'conta' ? (candidatos || []).find((c) => c.colaborador_id === escolhido)?.nome || '' : nova.nome.trim();
      let login: { email?: string; senha?: string } = {};
      if (r.precisa_login) {
        try {
          login = await criarLoginAdmin(r.colaborador_id);
        } catch (err) {
          return onFeito({ nome, aviso: `${nome} ficou como administrador, mas o login não foi criado: ${mensagemDeErro(err)}` });
        }
      }
      if (assinante) {
        try {
          await definirAdminContaPlataforma(r.colaborador_id, true);
          for (const antigo of assinante.substituir.filter((id) => id !== r.colaborador_id)) await definirAdminContaPlataforma(antigo, false);
        } catch (err) {
          return onFeito({ nome, ...login, aviso: `${nome} não virou o assinante: ${mensagemDeErro(err)}` });
        }
      }
      onFeito({ nome, ...login });
    } catch (err) {
      setErro(mensagemDeErro(err));
      setSalvando(false);
    }
  };

  const fechar = () => {
    if (!salvando) onFechar();
  };

  return (
    <Janela
      titulo={assinante ? 'Assinante da conta' : `Quem assume ${empresa.nome}`}
      subtitulo={
        assinante
          ? `A pessoa vira Administrador da T.I. de ${empresa.nome}, recebe o login se ainda não tiver e passa a ser o assinante`
          : 'A pessoa vira Administrador da T.I. desta empresa, recebe o login se ainda não tiver e, se a conta ficaria sem, vira responsável por ela'
      }
      icone={<UserPlus />}
      onFechar={fechar}
      rodape={
        <div className="ml-auto flex gap-2">
          <button type="button" onClick={fechar} disabled={salvando} className="btn btn-secundario">
            Cancelar
          </button>
          <button type="submit" form="form-assumir" disabled={salvando || !candidatos} className="btn btn-primario">
            {salvando ? 'Salvando…' : 'Confirmar'}
          </button>
        </div>
      }
    >
      <form id="form-assumir" onSubmit={salvar} className="space-y-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Quem assume">
          <button type="button" aria-pressed={modo === 'conta'} disabled={!candidatos?.length} onClick={() => setModo('conta')} className={`btn btn-sm ${modo === 'conta' ? 'btn-primario' : 'btn-secundario'}`}>
            Alguém da conta
          </button>
          <button type="button" aria-pressed={modo === 'nova'} onClick={() => setModo('nova')} className={`btn btn-sm ${modo === 'nova' ? 'btn-primario' : 'btn-secundario'}`}>
            Pessoa nova
          </button>
        </div>
        {modo === 'conta' ? (
          <div>
            <label htmlFor="assumir-pessoa" className="rotulo">
              Pessoa
            </label>
            <select id="assumir-pessoa" value={escolhido} onChange={(e) => setEscolhido(e.target.value)} className="campo">
              <option value="">{candidatos ? 'Escolha a pessoa' : 'Carregando…'}</option>
              {desta.length > 0 && (
                <optgroup label={`Pessoas de ${empresa.nome}`}>
                  {desta.map((c) => (
                    <option key={c.colaborador_id} value={c.colaborador_id}>
                      {c.nome} — {c.email}
                      {c.tem_login ? '' : ' (recebe login)'}
                    </option>
                  ))}
                </optgroup>
              )}
              {outras.length > 0 && (
                <optgroup label="Com login em outra empresa da conta">
                  {outras.map((c) => (
                    <option key={c.colaborador_id} value={c.colaborador_id}>
                      {c.nome} — {c.empresa_nome}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <label htmlFor="assumir-nome" className="rotulo">
                Nome
              </label>
              <input id="assumir-nome" value={nova.nome} onChange={(e) => setNova({ ...nova, nome: e.target.value })} className="campo" />
            </div>
            <div>
              <label htmlFor="assumir-email" className="rotulo">
                E-mail
              </label>
              <input id="assumir-email" type="email" value={nova.email} onChange={(e) => setNova({ ...nova, email: e.target.value })} className="campo" />
            </div>
          </div>
        )}
        {erro && <p className="erro">{erro}</p>}
      </form>
    </Janela>
  );
};
